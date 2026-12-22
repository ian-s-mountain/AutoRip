import { startCdScan, type CdScanResult } from "./cdRip.js";
import { readDisc, type DiscReading } from "./discStatus.js";
import { acquireDrive, releaseDrive } from "./driveLock.js";
import { startDiscScan, type ScanResult } from "./handbrake.js";
import { ScanError, type ScanErrorCode, type ScanHandle } from "./processUtil.js";

/**
 * Disc analysis as a background task with a pollable state, instead of an
 * HTTP request held open for the whole HandBrakeCLI --scan. A damaged
 * DVD can make each unreadable sector cost ~7 s of drive
 * retries, so a scan may run for minutes: the old request-bound design hit
 * nginx's 180 s proxy timeout (bare "504" in the UI) while HandBrake kept
 * reading the disc in the background with nobody waiting for it.
 *
 * Lifecycle: idle → scanning → done | failed. Only one analysis at a time,
 * never during a rip (shared drive lock). The finished state is kept for the
 * disc in the drive (identified by its udev fingerprint), so reloading the
 * page reuses the result instead of reading the disc again; it is dropped
 * when the disc is removed or changed, or after a rip batch ejects it.
 */

export type ScanKind = "dvd" | "cd";
export type ScanStatus = "idle" | "scanning" | "done" | "failed";

/** Analysis time limits. Overridable through optional env vars; defaults fit a typical drive. */
const DVD_SCAN_TIMEOUT_SECONDS = Number(process.env.SCAN_TIMEOUT_SECONDS) || 8 * 60;
const CD_SCAN_TIMEOUT_SECONDS = Number(process.env.CD_SCAN_TIMEOUT_SECONDS) || 2 * 60;

interface ScanRecord {
  status: ScanStatus;
  kind: ScanKind | null;
  fingerprint: string | null;
  startedAt: Date | null;
  finishedAt: Date | null;
  readErrors: number;
  result: ScanResult | CdScanResult | null;
  error: string | null;
  errorCode: ScanErrorCode | null;
  errorDetail: string | null;
  /** Set while status is "scanning". */
  handle: ScanHandle<unknown> | null;
  /** True once abort() was called; the process may still be exiting. */
  stopping: boolean;
}

/** Public view of the scan state (JSON-serialisable). `result` is omitted in the summary. */
export interface ScanStateView {
  status: ScanStatus;
  kind: ScanKind | null;
  startedAt: string | null;
  finishedAt: string | null;
  elapsedSeconds: number | null;
  timeoutSeconds: number | null;
  readErrors: number;
  stopping: boolean;
  error: string | null;
  errorCode: ScanErrorCode | null;
  errorDetail: string | null;
  result?: ScanResult | CdScanResult | null;
}

function idleRecord(): ScanRecord {
  return {
    status: "idle",
    kind: null,
    fingerprint: null,
    startedAt: null,
    finishedAt: null,
    readErrors: 0,
    result: null,
    error: null,
    errorCode: null,
    errorDetail: null,
    handle: null,
    stopping: false,
  };
}

let current: ScanRecord = idleRecord();

function timeoutFor(kind: ScanKind): number {
  return kind === "dvd" ? DVD_SCAN_TIMEOUT_SECONDS : CD_SCAN_TIMEOUT_SECONDS;
}

function toView(rec: ScanRecord, withResult: boolean): ScanStateView {
  const end = rec.finishedAt ?? (rec.status === "scanning" ? new Date() : null);
  const view: ScanStateView = {
    status: rec.status,
    kind: rec.kind,
    startedAt: rec.startedAt?.toISOString() ?? null,
    finishedAt: rec.finishedAt?.toISOString() ?? null,
    elapsedSeconds: rec.startedAt && end ? Math.round((end.getTime() - rec.startedAt.getTime()) / 1000) : null,
    timeoutSeconds: rec.kind ? timeoutFor(rec.kind) : null,
    readErrors: rec.readErrors,
    stopping: rec.stopping,
    error: rec.error,
    errorCode: rec.errorCode,
    errorDetail: rec.errorDetail,
  };
  if (withResult) view.result = rec.result;
  return view;
}

/**
 * Drops a finished analysis that no longer matches the disc in the drive.
 * A running analysis is left alone: if its disc was pulled out, the tool
 * fails on its own and the state becomes "failed".
 */
export function syncWithDisc(disc: DiscReading): void {
  if (current.status === "scanning") return;
  if (current.status === "idle") return;
  if (!disc.state.present || disc.fingerprint !== current.fingerprint) current = idleRecord();
}

/** Forget any finished analysis (called after a rip batch ejects the disc). */
export function invalidateScan(): void {
  if (current.status !== "scanning") current = idleRecord();
}

export function getScanState(withResult: boolean): ScanStateView {
  return toView(current, withResult);
}

export class ScanRequestError extends Error {
  constructor(
    readonly httpStatus: number,
    readonly code: string,
    message: string
  ) {
    super(message);
  }
}

/**
 * Starts an analysis, or returns the one already running / already finished
 * for this disc (so several tabs polling at once never launch two
 * HandBrakeCLI processes). `force` re-analyses a disc whose result is cached
 * (the "Analyser à nouveau" / "Réessayer" button).
 *
 * Throws DriveBusyError while a rip holds the drive, ScanRequestError when
 * no disc is present or another kind of analysis is running.
 */
export async function startScan(kind: ScanKind, force = false): Promise<ScanStateView> {
  const disc = await readDisc();
  syncWithDisc(disc);

  if (current.status === "scanning") {
    if (current.kind === kind) return toView(current, true);
    throw new ScanRequestError(409, "busy", "Une autre analyse est déjà en cours sur ce lecteur.");
  }
  if (!disc.state.present) {
    throw new ScanRequestError(409, "no-disc", "Aucun disque dans le lecteur.");
  }
  if (!force && current.kind === kind && current.fingerprint === disc.fingerprint && current.status !== "idle") {
    return toView(current, true);
  }

  acquireDrive("scanning"); // throws DriveBusyError during a rip — nothing to undo yet

  const rec: ScanRecord = {
    ...idleRecord(),
    status: "scanning",
    kind,
    fingerprint: disc.fingerprint,
    startedAt: new Date(),
  };
  let handle: ScanHandle<unknown>;
  try {
    handle =
      kind === "dvd"
        ? startDiscScan((total) => {
            rec.readErrors = total;
          })
        : startCdScan();
  } catch (err) {
    releaseDrive("scanning");
    throw err;
  }
  rec.handle = handle;
  current = rec;

  const timer = setTimeout(() => {
    console.error(`[scanManager] ${kind} analysis exceeded ${timeoutFor(kind)} s, stopping it`);
    rec.stopping = true;
    handle.abort("timeout");
  }, timeoutFor(kind) * 1000);

  // Settles only after the tool has exited, so the drive is released only
  // when nothing reads the disc anymore.
  handle.promise
    .then(
      (result) => {
        rec.status = "done";
        rec.result = result as ScanResult | CdScanResult;
      },
      (err: unknown) => {
        rec.status = "failed";
        if (err instanceof ScanError) {
          rec.error = err.message;
          rec.errorCode = err.code;
          rec.errorDetail = err.detail;
        } else {
          rec.error = (err as Error)?.message ?? String(err);
          rec.errorCode = "tool";
        }
      }
    )
    .finally(() => {
      clearTimeout(timer);
      rec.finishedAt = new Date();
      rec.handle = null;
      rec.stopping = false;
      releaseDrive("scanning");
      console.log(
        `[scanManager] ${kind} analysis ${rec.status} in ${Math.round((rec.finishedAt.getTime() - rec.startedAt!.getTime()) / 1000)} s` +
          (rec.readErrors ? ` (${rec.readErrors} read error(s))` : "")
      );
    });

  return toView(rec, true);
}

/** Stops the running analysis. Returns false if none was running. */
export function cancelScan(): boolean {
  if (current.status !== "scanning" || !current.handle) return false;
  current.stopping = true;
  current.handle.abort("cancelled");
  return true;
}

import { useCallback, useEffect, useRef, useState } from "react";
import { api, type DriveStatus, type ScanKind, type ScanState } from "../api/client";

/** Minimum delay between two automatic analysis requests (e.g. after a 409). */
const AUTO_RETRY_MS = 15_000;
/** Refresh rate of the analysis state while it runs (elapsed time, read errors). */
const SCANNING_POLL_MS = 2000;

export interface DiscScan<R> {
  /** Analysis state for this kind of disc, null when there is none (no disc, never analysed). */
  scan: ScanState<R> | null;
  /** The finished result, shortcut for scan.result when scan.status is "done". */
  result: R | null;
  /** Error of the last start/cancel request itself (not of the analysis). */
  requestError: string | null;
  /** Starts the analysis; `force` re-reads a disc already analysed (retry, "analyser à nouveau"). */
  start: (force?: boolean) => Promise<void>;
  cancel: () => Promise<void>;
}

/**
 * Disc analysis seen from the page. The analysis itself runs on the server
 * (see backend scanManager): this hook only mirrors its state, so a reload
 * or a second tab shows the same analysis instead of starting another one.
 *
 * With `auto`, the analysis is requested once a disc is in the drive, the
 * drive is idle and the server has no analysis for this disc yet. It is
 * never requested during a rip, and a failed or cancelled analysis is not
 * retried automatically (the server keeps the failure for that disc): a
 * damaged disc would otherwise be re-read for minutes on every reload.
 */
export function useDiscScan<R>(kind: ScanKind, drive: DriveStatus | null, auto: boolean): DiscScan<R> {
  const [scan, setScan] = useState<ScanState<R> | null>(null);
  const [requestError, setRequestError] = useState<string | null>(null);
  const lastAutoAttempt = useRef(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const accept = useCallback(
    (next: ScanState<R>) => {
      if (!mounted.current) return;
      setScan(next.kind === kind && next.status !== "idle" ? next : null);
    },
    [kind]
  );

  const fetchState = useCallback(async () => {
    try {
      accept(await api.getScan<R>());
    } catch {
      // transient: the next status poll triggers another fetch
    }
  }, [accept]);

  // Server-side summary from the status poll; fetch the full state (with the
  // result) only when it actually changes.
  const summary = drive?.scan ?? null;
  const summaryKey = summary ? `${summary.kind}|${summary.status}|${summary.startedAt}|${summary.finishedAt}` : "none";
  useEffect(() => {
    if (!summary) return;
    if (summary.kind !== kind || summary.status === "idle") {
      setScan(null);
      return;
    }
    void fetchState();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [summaryKey, kind, fetchState]);

  // Faster refresh while the analysis runs.
  const scanning = scan?.status === "scanning";
  useEffect(() => {
    if (!scanning) return;
    const timer = setInterval(() => void fetchState(), SCANNING_POLL_MS);
    return () => clearInterval(timer);
  }, [scanning, fetchState]);

  const start = useCallback(
    async (force = false) => {
      setRequestError(null);
      try {
        const next = kind === "dvd" ? await api.scanDisc(force) : await api.scanCd(force);
        accept(next as unknown as ScanState<R>);
      } catch (err) {
        if (mounted.current) setRequestError((err as Error).message);
      }
    },
    [kind, accept]
  );

  const cancel = useCallback(async () => {
    setRequestError(null);
    try {
      await api.cancelScan();
      await fetchState();
    } catch (err) {
      if (mounted.current) setRequestError((err as Error).message);
    }
  }, [fetchState]);

  // Automatic start.
  const canAutoStart =
    auto &&
    drive !== null &&
    drive.present &&
    drive.activity === "idle" &&
    drive.batch === null &&
    (summary === null || summary.status === "idle" || (summary.kind !== kind && summary.status !== "scanning"));
  useEffect(() => {
    if (!canAutoStart) return;
    const now = Date.now();
    if (now - lastAutoAttempt.current < AUTO_RETRY_MS) return;
    lastAutoAttempt.current = now;
    void start(false).catch(() => {});
  }, [canAutoStart, summaryKey, start]);

  // A "busy" answer is expected when a rip started meanwhile: not worth showing.
  const shownError = requestError && !(drive?.activity === "ripping") ? requestError : null;

  return {
    scan,
    result: scan?.status === "done" ? (scan.result ?? null) : null,
    requestError: shownError,
    start,
    cancel,
  };
}

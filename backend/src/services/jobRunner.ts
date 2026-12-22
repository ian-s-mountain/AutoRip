import { randomUUID } from "node:crypto";
import { access, copyFile, constants as fsConstants, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import type { Response } from "express";
import { prisma } from "../db.js";
import { startCdRip } from "./cdRip.js";
import { assertDiscUnprotected } from "./discProtection.js";
import { ejectDisc } from "./discStatus.js";
import { acquireDrive, releaseDrive } from "./driveLock.js";
import { startRip } from "./handbrake.js";
import {
  cdTrackOutputPath,
  ensureMusicTmpDir,
  ensureParentDir,
  ensureTmpDir,
  filmOutputPath,
  serieOutputPath,
  tempFlacPath,
  tempOutputPath,
} from "./paths.js";
import { ScanError } from "./processUtil.js";
import { invalidateScan } from "./scanManager.js";

/** Below nginx's 180 s limit, so the client always gets a real answer. */
const PROTECTION_CHECK_TIMEOUT_MS = 150_000;

/**
 * A container restart (redeploy, crash, host reboot) kills any in-flight
 * HandBrakeCLI process without giving processBatch's catch block a chance to
 * run — the in-memory `running` lock resets to null on the new process, but
 * the DB row is left forever stuck at "ripping"/"queued" and its partial
 * .rip_tmp file never gets cleaned up. Call this once at startup.
 */
export async function reconcileStaleJobs(): Promise<void> {
  const stale = await prisma.job.findMany({ where: { status: { in: ["ripping", "queued"] } } });
  for (const job of stale) {
    const tempPath = job.type === "cd" ? tempFlacPath(job.id) : tempOutputPath(job.id);
    await rm(tempPath, { force: true }).catch((err) => console.error(`[reconcileStaleJobs] could not remove ${tempPath}:`, err));
    await prisma.job.update({
      where: { id: job.id },
      data: { status: "failed", error: "Interrompu par un redémarrage du conteneur", finishedAt: new Date() },
    });
  }
  if (stale.length > 0) {
    console.log(`[reconcileStaleJobs] cleaned up ${stale.length} stale job(s) from a previous run`);
  }
}

export interface FilmSerieRipItemParams {
  type: "film" | "serie";
  titleIndex: number;
  name: string;
  year?: number;
  season?: number;
  episode?: number;
  audioTrackIds: number[];
  subtitleTrackIds: number[];
  encoder: "qsv_h264" | "x264" | "x265";
  quality: number;
}

export interface CdRipItemParams {
  type: "cd";
  discid: string;
  albumArtist: string;
  name: string; // album title
  year?: number;
  trackNumber: number;
  trackTitle: string;
}

export type RipItemParams = FilmSerieRipItemParams | CdRipItemParams;

// Checks the single-literal "cd" discriminant first, so the else branch
// narrows cleanly to FilmSerieRipItemParams — checking "film"/"serie" first
// would require TS to exclude both literals of that interface's combined
// `"film" | "serie"` type field to reach the cd case, which it doesn't do.
function resolveFinalPath(item: RipItemParams): string {
  if (item.type === "cd") {
    return cdTrackOutputPath(item.albumArtist, item.name, item.year, item.trackNumber, item.trackTitle);
  }
  if (item.type === "film") return filmOutputPath(item.name, item.year);
  return serieOutputPath(item.name, item.season!, item.episode!);
}

async function exists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

/**
 * Never overwrite a file already in the library (an earlier rip of the same
 * film, or a hand-placed file): rename() silently replaces its target, so a
 * second rip under the same name used to destroy the first one. Appends
 * " (2)", " (3)"… before the extension instead.
 */
async function nonClobberingPath(finalPath: string): Promise<string> {
  if (!(await exists(finalPath))) return finalPath;
  const ext = path.extname(finalPath);
  const base = finalPath.slice(0, finalPath.length - ext.length);
  for (let n = 2; n < 100; n++) {
    const candidate = `${base} (${n})${ext}`;
    if (!(await exists(candidate))) return candidate;
  }
  throw new Error(`Trop de fichiers portent déjà le nom ${path.basename(finalPath)}`);
}

/**
 * Move the finished file from .rip_tmp into the library.
 *
 * rename() fails with EXDEV when the destination sits on another filesystem.
 * That is the normal case with the provided compose.yml: films, series and the
 * working folder are separate mounts, even when they sit on the same disk. Fall back to a
 * copy into a ".partial" file next to the destination (so Jellyfin never sees
 * a half-written film), an atomic rename within that directory, then removal
 * of the temporary file. If the copy fails, the temporary file is kept.
 */
export async function moveIntoLibrary(tempPath: string, finalPath: string): Promise<void> {
  try {
    await rename(tempPath, finalPath);
    return;
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code !== "EXDEV") throw err;
  }
  const partialPath = `${finalPath}.partial`;
  try {
    await copyFile(tempPath, partialPath, fsConstants.COPYFILE_EXCL);
    await rename(partialPath, finalPath);
  } catch (err) {
    await rm(partialPath, { force: true }).catch(() => {});
    throw err;
  }
  await rm(tempPath, { force: true }).catch((rmErr) =>
    console.error(`[moveIntoLibrary] copied to ${finalPath} but could not remove ${tempPath}:`, rmErr)
  );
}

interface LiveProgress {
  jobId: string;
  percent: number;
  etaSeconds: number | null;
}

interface RunningState {
  batchId: string;
  jobIds: string[];
  currentIndex: number;
  kill: () => void;
  cancelRequested: boolean;
  /** Latest progress of the current item, kept in memory (DB writes are throttled). */
  progress: LiveProgress | null;
}

let running: RunningState | null = null;
const subscribers = new Map<string, Set<Response>>();

export function getRunningBatch(): { batchId: string; jobIds: string[]; currentIndex: number } | null {
  if (!running) return null;
  const { batchId, jobIds, currentIndex } = running;
  return { batchId, jobIds, currentIndex };
}

/** State of every item of a batch, sent on each SSE (re)connection so a client never depends on events it missed. */
export interface BatchItemSnapshot {
  jobId: string;
  index: number;
  total: number;
  type: string;
  name: string;
  season: number | null;
  episode: number | null;
  trackNumber: number | null;
  trackTitle: string | null;
  status: "queued" | "ripping" | "done" | "failed";
  percent: number;
  etaSeconds: number | null;
  outputPath: string | null;
  sizeBytes: number | null;
  error: string | null;
}

export interface BatchSnapshot {
  batchId: string;
  /** false once the batch is over (or unknown): no further events will come. */
  running: boolean;
  items: BatchItemSnapshot[];
}

async function buildSnapshot(batchId: string): Promise<BatchSnapshot> {
  const jobs = await prisma.job.findMany({ where: { batchId }, orderBy: { batchIndex: "asc" } });
  const live = running?.batchId === batchId ? running : null;
  return {
    batchId,
    running: live !== null,
    items: jobs.map((j) => {
      const liveProgress = live?.progress?.jobId === j.id ? live.progress : null;
      return {
        jobId: j.id,
        index: j.batchIndex,
        total: j.batchTotal,
        type: j.type,
        name: j.name,
        season: j.season,
        episode: j.episode,
        trackNumber: j.trackNumber,
        trackTitle: j.trackTitle,
        status: j.status as BatchItemSnapshot["status"],
        percent: j.status === "done" ? 100 : (liveProgress?.percent ?? Math.round(j.progress)),
        etaSeconds: liveProgress?.etaSeconds ?? null,
        outputPath: j.outputPath,
        sizeBytes: j.sizeBytes === null ? null : Number(j.sizeBytes),
        error: j.error,
      };
    }),
  };
}

function writeEvent(res: Response, event: string, data: unknown): void {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function broadcast(batchId: string, event: string, data: unknown): void {
  const set = subscribers.get(batchId);
  if (!set) return;
  for (const res of set) writeEvent(res, event, data);
}

/**
 * Server-Sent Events stream for one batch. Starts with a full `snapshot`
 * (so a page reloaded mid-rip, or another device, gets the current state
 * immediately), then live events, plus a `ping` every 20 s: it keeps proxies
 * from closing an idle connection and lets the client notice a dead one
 * (laptop sleep) and reconnect. For a batch that is already over, sends the
 * final snapshot and `batch-done`, then closes.
 */
export async function streamBatchEvents(batchId: string, res: Response): Promise<void> {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  // Browser reconnection delay after a network drop.
  res.write("retry: 3000\n\n");
  res.on("error", (err) => console.error("[sse] write error:", err.message));

  let closed = false;
  res.on("close", () => {
    closed = true;
  });

  const snapshot = await buildSnapshot(batchId);
  if (closed) return;
  // Re-check after the await: the batch may have ended meanwhile.
  if (!snapshot.running || running?.batchId !== batchId) {
    writeEvent(res, "snapshot", snapshot.running ? await buildSnapshot(batchId) : snapshot);
    writeEvent(res, "batch-done", {});
    res.end();
    return;
  }

  writeEvent(res, "snapshot", snapshot);
  if (!subscribers.has(batchId)) subscribers.set(batchId, new Set());
  subscribers.get(batchId)!.add(res);
  const heartbeat = setInterval(() => writeEvent(res, "ping", { t: Date.now() }), 20_000);
  res.on("close", () => {
    clearInterval(heartbeat);
    subscribers.get(batchId)?.delete(res);
  });
}

/** Rejects with a ScanError, before anything is written, unless the DVD in the drive is unprotected. */
async function assertDvdCanBeCopied(): Promise<void> {
  const timeout = new AbortController();
  const timer = setTimeout(
    () => timeout.abort(new ScanError("timeout", "La vérification du disque n'a pas abouti dans le temps imparti : rien n'a été copié.")),
    PROTECTION_CHECK_TIMEOUT_MS
  );
  try {
    await assertDiscUnprotected(timeout.signal);
  } finally {
    clearTimeout(timer);
  }
}

export async function startBatch(items: RipItemParams[]): Promise<{ batchId: string; jobIds: string[] }> {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error("Aucun titre sélectionné");
  }
  // Taken synchronously, before any await: two simultaneous requests (double
  // click, two tabs) can no longer both pass the "already running" check.
  // Also refuses while a disc analysis is reading the drive.
  acquireDrive("ripping");

  let jobIds: string[];
  const batchId = randomUUID();
  try {
    // Checked again here, not only during the analysis: the disc may have been
    // swapped, and a direct API call may skip the analysis altogether.
    if (items.some((i) => i.type !== "cd")) await assertDvdCanBeCopied();

    // Before creating any job: if the share is unreachable, fail cleanly
    // instead of leaving "queued" rows behind.
    if (items.some((i) => i.type === "cd")) await ensureMusicTmpDir();
    if (items.some((i) => i.type !== "cd")) await ensureTmpDir();

    const jobs = await prisma.$transaction(
      items.map((item, index) =>
        prisma.job.create({
          data:
            item.type === "cd"
              ? {
                  batchId,
                  batchIndex: index,
                  batchTotal: items.length,
                  type: item.type,
                  name: item.name,
                  year: item.year,
                  titleIndex: null,
                  audioTrackIds: "",
                  subtitleTrackIds: "",
                  encoder: "flac",
                  quality: 0,
                  status: "queued",
                  discid: item.discid,
                  trackNumber: item.trackNumber,
                  trackTitle: item.trackTitle,
                  albumArtist: item.albumArtist,
                }
              : {
                  batchId,
                  batchIndex: index,
                  batchTotal: items.length,
                  type: item.type,
                  name: item.name,
                  year: item.year,
                  season: item.season,
                  episode: item.episode,
                  titleIndex: item.titleIndex,
                  audioTrackIds: item.audioTrackIds.join(","),
                  subtitleTrackIds: item.subtitleTrackIds.join(","),
                  encoder: item.encoder,
                  quality: item.quality,
                  status: "queued",
                },
        })
      )
    );
    jobIds = jobs.map((j) => j.id);
  } catch (err) {
    releaseDrive("ripping");
    throw err;
  }

  const state: RunningState = {
    batchId,
    jobIds,
    currentIndex: 0,
    kill: () => {},
    cancelRequested: false,
    progress: null,
  };
  running = state;

  // An unhandled rejection would crash the process under Node 24.
  processBatch(state, items).catch((err) => console.error("[processBatch] unhandled error", err));

  return { batchId, jobIds };
}

async function processBatch(state: RunningState, items: RipItemParams[]): Promise<void> {
  const { batchId, jobIds } = state;
  try {
    for (let i = 0; i < items.length; i++) {
      if (state.cancelRequested) break;
      state.currentIndex = i;
      const item = items[i];
      const jobId = jobIds[i];
      state.progress = { jobId, percent: 0, etaSeconds: null };

      await prisma.job.update({ where: { id: jobId }, data: { status: "ripping" } });
      broadcast(batchId, "item-start", {
        jobId,
        index: i,
        total: items.length,
        name: item.name,
        episode: item.type === "film" || item.type === "serie" ? item.episode : undefined,
      });

      const tempPath = item.type === "cd" ? tempFlacPath(jobId) : tempOutputPath(jobId);
      let lastSavedPercent = -1;
      const onProgress = (percent: number, etaSeconds: number | null) => {
        state.progress = { jobId, percent, etaSeconds };
        // HandBrake reports several times per second: only hit SQLite when
        // the whole-number percentage actually changes.
        if (percent !== lastSavedPercent) {
          lastSavedPercent = percent;
          prisma.job.update({ where: { id: jobId }, data: { progress: percent } }).catch(() => {});
        }
        broadcast(batchId, "progress", { jobId, percent, etaSeconds });
      };

      let encoded = false;
      let placedPath: string | null = null;
      try {
        const { promise, kill } =
          item.type === "cd"
            ? startCdRip(
                {
                  trackNumber: item.trackNumber,
                  trackTitle: item.trackTitle,
                  albumArtist: item.albumArtist,
                  album: item.name,
                  year: item.year,
                },
                tempPath,
                (progress) => onProgress(progress.percent, null)
              )
            : startRip(
                {
                  titleIndex: item.titleIndex,
                  audioTrackIds: item.audioTrackIds,
                  subtitleTrackIds: item.subtitleTrackIds,
                  encoder: item.encoder,
                  quality: item.quality,
                  outputPath: tempPath,
                },
                (progress) => onProgress(progress.percent, progress.etaSeconds)
              );
        state.kill = kill;
        // A cancel that arrived while the item was being set up (kill was
        // still a no-op) must still stop the process that just started.
        if (state.cancelRequested) kill();
        await promise;
        state.kill = () => {};
        encoded = true;

        const finalPath = await nonClobberingPath(resolveFinalPath(item));
        await ensureParentDir(finalPath);
        await moveIntoLibrary(tempPath, finalPath);
        // From here the file is in the library: tempPath no longer exists.
        placedPath = finalPath;
        // The size is only informative: a CIFS hiccup on stat must not turn a
        // successful rip into a failure.
        const size = await stat(finalPath).then(
          (s) => s.size,
          (statErr) => {
            console.error(`[processBatch] could not stat ${finalPath}:`, statErr);
            return null;
          }
        );

        await prisma.job.update({
          where: { id: jobId },
          data: { status: "done", progress: 100, outputPath: finalPath, sizeBytes: size, finishedAt: new Date() },
        });
        broadcast(batchId, "item-done", { jobId, outputPath: finalPath, sizeBytes: size });
      } catch (err) {
        state.kill = () => {};
        const reason = (err as Error)?.message ?? String(err);
        let message: string;
        if (placedPath) {
          // Already moved into the library; only the bookkeeping failed.
          message = `Rip terminé et rangé dans ${placedPath}, mais son enregistrement a échoué (${reason}).`;
          console.error(`[processBatch] ${message}`);
        } else if (encoded) {
          // The encode succeeded; only moving it into the library failed
          // (share unmounted, permissions…). Keep the file: it is an hour
          // and a half of work and can be moved by hand.
          message = `Rip terminé, mais le rangement du fichier a échoué (${reason}). Le fichier est resté dans ${tempPath}.`;
          console.error(`[processBatch] ${message}`);
        } else {
          message = state.cancelRequested ? "Annulé par l'utilisateur" : reason;
          await rm(tempPath, { force: true }).catch((rmErr) =>
            console.error(`[processBatch] could not remove ${tempPath}:`, rmErr)
          );
        }
        await prisma.job
          .update({ where: { id: jobId }, data: { status: "failed", error: message, finishedAt: new Date() } })
          .catch((dbErr) => console.error("[processBatch] could not mark job failed:", dbErr));
        broadcast(batchId, "item-error", { jobId, message });
        break;
      }
    }
  } catch (err) {
    console.error("[processBatch] unexpected error", err);
  } finally {
    await finishBatch(state);
  }
}

/**
 * Always runs, whatever happened in the loop: without it, an exception (DB
 * error, share error while cleaning up) used to leave `running` set forever,
 * blocking the drive until the container restarted.
 */
async function finishBatch(state: RunningState): Promise<void> {
  const { batchId } = state;
  const finishedAt = new Date();
  await prisma.job
    .updateMany({
      where: { batchId, status: "queued" },
      data: {
        status: "failed",
        error: state.cancelRequested ? "Annulé par l'utilisateur" : "File d'attente interrompue",
        finishedAt,
      },
    })
    .catch((err) => console.error("[finishBatch] could not close queued jobs:", err));
  await prisma.job
    .updateMany({
      where: { batchId, status: "ripping" },
      data: { status: "failed", error: "Interrompu par une erreur interne", finishedAt },
    })
    .catch((err) => console.error("[finishBatch] could not close ripping job:", err));

  try {
    // Eject while still holding the drive, so no analysis can start on the
    // disc that is being ejected.
    await ejectDisc();
    invalidateScan();
  } catch (err) {
    console.error("[finishBatch] eject/invalidate failed:", err);
  } finally {
    // Whatever happens above, never leave the drive locked until a restart.
    running = null;
    releaseDrive("ripping");
  }

  try {
    const snapshot = await buildSnapshot(batchId).catch((err) => {
      console.error("[finishBatch] could not build final snapshot:", err);
      return null;
    });
    if (snapshot) broadcast(batchId, "snapshot", snapshot);
    broadcast(batchId, "batch-done", {});
    for (const res of subscribers.get(batchId) ?? []) res.end();
  } catch (err) {
    console.error("[finishBatch] could not notify subscribers:", err);
  } finally {
    subscribers.delete(batchId);
  }
}

export function cancelRunningBatch(): boolean {
  if (!running) return false;
  running.cancelRequested = true;
  running.kill();
  return true;
}

import { Router, type Response } from "express";
import { readDisc } from "../services/discStatus.js";
import { currentDriveActivity, DriveBusyError } from "../services/driveLock.js";
import { getRunningBatch } from "../services/jobRunner.js";
import {
  cancelScan,
  getScanState,
  ScanRequestError,
  startScan,
  syncWithDisc,
  type ScanKind,
} from "../services/scanManager.js";

export const discRouter = Router();

/**
 * Everything the UI needs to decide what to show, in one cheap call (udev
 * database only, the disc itself is never read): disc presence/kind, what the
 * drive is doing, the running batch if any, and the analysis state without
 * its (bigger) result. Polled every few seconds by every open tab.
 */
discRouter.get("/status", async (_req, res) => {
  const disc = await readDisc();
  syncWithDisc(disc);
  res.json({
    ...disc.state,
    activity: currentDriveActivity(),
    batch: getRunningBatch(),
    scan: getScanState(false),
  });
});

/** Full analysis state, including the result once it is "done". */
discRouter.get("/scan", async (_req, res) => {
  syncWithDisc(await readDisc());
  res.json(getScanState(true));
});

function sendScanError(res: Response, err: unknown): void {
  if (err instanceof DriveBusyError) {
    res.status(409).json({ error: err.message, code: err.code, activity: err.activity });
  } else if (err instanceof ScanRequestError) {
    res.status(err.httpStatus).json({ error: err.message, code: err.code });
  } else {
    console.error("[disc] scan request failed:", err);
    res.status(500).json({ error: (err as Error)?.message ?? String(err) });
  }
}

/**
 * Starts the analysis in the background and answers at once (202) with its
 * state; the client then polls GET /scan. Idempotent: returns the running or
 * cached analysis instead of launching a second one. Body: { force?: boolean }.
 */
function scanHandler(kind: ScanKind) {
  return async (req: { body?: { force?: unknown } }, res: Response) => {
    try {
      const state = await startScan(kind, req.body?.force === true);
      res.status(state.status === "scanning" ? 202 : 200).json(state);
    } catch (err) {
      sendScanError(res, err);
    }
  };
}

discRouter.post("/scan", scanHandler("dvd"));
discRouter.post("/scan-cd", scanHandler("cd"));

discRouter.post("/scan/cancel", (_req, res) => {
  res.json({ cancelled: cancelScan() });
});

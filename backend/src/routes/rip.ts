import { Router } from "express";
import { ScanError } from "../services/processUtil.js";
import { cancelRunningBatch, getRunningBatch, startBatch, streamBatchEvents } from "../services/jobRunner.js";

export const ripRouter = Router();

ripRouter.post("/batch", async (req, res) => {
  try {
    const { items } = (req.body ?? {}) as { items: Parameters<typeof startBatch>[0] };
    const result = await startBatch(items);
    res.status(201).json(result);
  } catch (err) {
    // ScanError: the disc was refused before anything was copied (protected…).
    res.status(err instanceof ScanError ? 422 : 409).json({ error: (err as Error).message, code: (err as { code?: string }).code });
  }
});

ripRouter.post("/cancel", (_req, res) => {
  const cancelled = cancelRunningBatch();
  res.json({ cancelled });
});

ripRouter.get("/current", (_req, res) => {
  res.json(getRunningBatch());
});

// Server-Sent Events stream for a given batch (a single film rip is just a
// batch of one): snapshot first, then item-start/progress/item-done/
// item-error, ping every 20 s, and a final snapshot + batch-done.
ripRouter.get("/:batchId/events", (req, res) => {
  streamBatchEvents(req.params.batchId, res).catch((err) => {
    console.error("[sse] stream failed:", err);
    if (!res.headersSent) res.status(500).json({ error: "Flux indisponible" });
    else res.end();
  });
});

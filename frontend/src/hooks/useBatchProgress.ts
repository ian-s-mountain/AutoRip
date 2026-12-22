import { useEffect, useState } from "react";
import {
  openBatchStream,
  type BatchItemSnapshot,
  type BatchItemStatus,
  type StreamConnection,
} from "../api/client";

/** One item of a batch as displayed (film, episode or CD track). */
export interface BatchItemState {
  jobId: string;
  index: number;
  total: number;
  /** Ready-to-display name: film title, "Épisode 3 — Série", "02. Titre de piste". */
  label: string;
  status: BatchItemStatus;
  percent: number;
  etaSeconds: number | null;
  outputPath: string | null;
  error: string | null;
}

export interface BatchProgress {
  items: BatchItemState[];
  /** True once the server said the batch is over (all items done, failed or cancelled). */
  done: boolean;
  connection: StreamConnection;
}

function labelFor(s: Pick<BatchItemSnapshot, "type" | "name" | "episode" | "trackNumber" | "trackTitle">): string {
  if (s.type === "cd") {
    const n = s.trackNumber != null ? String(s.trackNumber).padStart(2, "0") + ". " : "";
    return `${n}${s.trackTitle ?? s.name}`;
  }
  if (s.episode != null) return `Épisode ${s.episode} — ${s.name}`;
  return s.name;
}

function fromSnapshot(s: BatchItemSnapshot): BatchItemState {
  return {
    jobId: s.jobId,
    index: s.index,
    total: s.total,
    label: labelFor(s),
    status: s.status,
    percent: s.percent,
    etaSeconds: s.etaSeconds,
    outputPath: s.outputPath,
    error: s.error,
  };
}

function patch(items: BatchItemState[], jobId: string, change: Partial<BatchItemState>): BatchItemState[] {
  return items.map((it) => (it.jobId === jobId ? { ...it, ...change } : it));
}

/**
 * Live state of one rip batch, rebuilt from the server: every (re)connection
 * starts with a full snapshot, then events update it. Survives page reloads
 * (the page finds the batch id through useDriveStatus) and connection drops
 * (openBatchStream reconnects on its own).
 */
export function useBatchProgress(batchId: string | null): BatchProgress {
  const [state, setState] = useState<BatchProgress>({ items: [], done: false, connection: "connecting" });

  useEffect(() => {
    setState({ items: [], done: false, connection: "connecting" });
    if (!batchId) return;

    const close = openBatchStream(batchId, {
      onSnapshot: (snap) =>
        setState((s) => ({ ...s, items: snap.items.map(fromSnapshot), done: s.done || !snap.running })),
      onItemStart: (e) =>
        setState((s) => {
          if (s.items.some((it) => it.jobId === e.jobId)) {
            return { ...s, items: patch(s.items, e.jobId, { status: "ripping", percent: 0, etaSeconds: null }) };
          }
          const added: BatchItemState = {
            jobId: e.jobId,
            index: e.index,
            total: e.total,
            label: e.episode != null ? `Épisode ${e.episode} — ${e.name}` : e.name,
            status: "ripping",
            percent: 0,
            etaSeconds: null,
            outputPath: null,
            error: null,
          };
          return { ...s, items: [...s.items, added].sort((a, b) => a.index - b.index) };
        }),
      onProgress: (e) =>
        setState((s) => ({ ...s, items: patch(s.items, e.jobId, { percent: e.percent, etaSeconds: e.etaSeconds }) })),
      onItemDone: (e) =>
        setState((s) => ({
          ...s,
          items: patch(s.items, e.jobId, { status: "done", percent: 100, etaSeconds: null, outputPath: e.outputPath }),
        })),
      onItemError: (e) =>
        setState((s) => ({ ...s, items: patch(s.items, e.jobId, { status: "failed", etaSeconds: null, error: e.message }) })),
      onBatchDone: () => setState((s) => ({ ...s, done: true, connection: "live" })),
      onConnectionChange: (connection) => setState((s) => (s.done ? s : { ...s, connection })),
    });
    return close;
  }, [batchId]);

  return state;
}

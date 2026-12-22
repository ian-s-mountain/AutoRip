import { useEffect, useState } from "react";
import { api } from "../api/client";
import { BatchProgressView } from "../components/BatchProgressView";
import { DiscStatusBanner } from "../components/DiscStatusBanner";
import { Icon } from "../components/Icon";
import { useBatchProgress } from "../hooks/useBatchProgress";
import { useDriveStatus } from "../hooks/useDriveStatus";
import { CdRipPage } from "./CdRipPage";
import { DvdRipPage } from "./DvdRipPage";

/**
 * Single physical drive, so the page shows one of two things:
 * - a rip batch (running, or finished and not yet dismissed), whatever disc
 *   is in the drive — the batch ejects the disc at the end, and its summary
 *   must stay visible after that;
 * - otherwise the DVD or CD flow, chosen from the disc kind.
 *
 * The running batch is discovered from the status poll, so a reload, another
 * tab or another device reattaches to a rip in progress.
 */
export function RipPage() {
  const { status: drive, error: driveError, refresh } = useDriveStatus();
  const [trackedBatchId, setTrackedBatchId] = useState<string | null>(null);

  const runningBatchId = drive?.batch?.batchId ?? null;
  // Remember the batch once seen, so its summary stays on screen after it
  // ends (the server then reports no running batch) until dismissed.
  useEffect(() => {
    if (runningBatchId) setTrackedBatchId(runningBatchId);
  }, [runningBatchId]);
  const shownBatchId = trackedBatchId ?? runningBatchId;

  function handleBatchStarted(batchId: string) {
    setTrackedBatchId(batchId);
    void refresh();
  }

  function handleDismiss() {
    setTrackedBatchId(null);
    void refresh();
  }

  return (
    <div className="page rip-page">
      <DiscStatusBanner
        present={drive?.present ?? false}
        kind={drive?.kind}
        activity={drive?.activity ?? "idle"}
        refused={drive?.scan.errorCode === "protected"}
        loading={drive === null && !driveError}
        connectionError={driveError}
      />

      {shownBatchId ? (
        <BatchSection key={shownBatchId} batchId={shownBatchId} onDismiss={handleDismiss} />
      ) : drive === null ? null : drive.kind === "audio-cd" ? (
        <CdRipPage drive={drive} onBatchStarted={handleBatchStarted} />
      ) : (
        <DvdRipPage drive={drive} onBatchStarted={handleBatchStarted} />
      )}
    </div>
  );
}

function BatchSection({ batchId, onDismiss }: { batchId: string; onDismiss: () => void }) {
  const progress = useBatchProgress(batchId);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  async function handleCancel() {
    if (!window.confirm("Annuler le rip en cours ? Le fichier en cours d'encodage sera supprimé.")) return;
    setCancelling(true);
    setCancelError(null);
    try {
      await api.cancelRip();
    } catch (err) {
      setCancelError((err as Error).message);
      setCancelling(false);
    }
  }

  return (
    <section className="card" aria-label="Suivi du rip">
      <BatchProgressView
        items={progress.items}
        batchDone={progress.done}
        connection={progress.connection}
        onCancel={handleCancel}
        cancelling={cancelling && !progress.done}
        onDismiss={onDismiss}
      />
      {cancelError && (
        <div className="callout callout--danger" role="alert" style={{ marginTop: 16 }}>
          <Icon name="alert" />
          <div className="callout-body">Annulation impossible : {cancelError}</div>
        </div>
      )}
    </section>
  );
}

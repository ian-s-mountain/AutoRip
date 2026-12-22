import type { ScanState } from "../api/client";
import { formatClock, formatDuration, plural } from "../format";
import { Icon, Spinner } from "./Icon";

interface Props {
  scan: ScanState<unknown> | null;
  /** Error of the start/cancel request itself. */
  requestError: string | null;
  /** True when a disc is present and the drive is free, i.e. an analysis can be started. */
  canStart: boolean;
  /** Label of the manual start button ("Analyser le disque", "Analyser le CD"…). */
  startLabel: string;
  onStart: (force: boolean) => void;
  onCancel: () => void;
}

/**
 * State of the disc analysis: running (elapsed time, read errors, stop
 * button), failed (readable reason, retry, technical details), finished
 * (re-analyse), or not started (manual start). Presentation only: the
 * state and actions come from useDiscScan.
 */
export function ScanStatusPanel({ scan, requestError, canStart, startLabel, onStart, onCancel }: Props) {
  return (
    <>
      {requestError && (
        <div className="callout callout--danger" role="alert">
          <Icon name="alert" />
          <div className="callout-body">{requestError}</div>
        </div>
      )}

      {scan?.status === "scanning" && (
        <section className="card scan-status" aria-label="Analyse du disque">
          <div className="scan-head">
            <span className="scan-head-icon">
              <Spinner />
            </span>
            <div className="scan-head-text" role="status" aria-live="polite">
              <span className="scan-head-title">{scan.stopping ? "Arrêt de l'analyse…" : "Analyse du disque en cours"}</span>
              <span className="muted">
                {scan.timeoutSeconds
                  ? `Arrêt automatique au bout de ${formatDuration(scan.timeoutSeconds)}.`
                  : "Lecture de la structure du disque."}
              </span>
            </div>
            <span className="scan-elapsed" aria-label="Temps écoulé">
              {formatClock(scan.elapsedSeconds ?? 0)}
            </span>
          </div>

          <div className="progress progress--thin progress-indeterminate" aria-hidden="true">
            <div className="progress-fill" />
          </div>

          {scan.readErrors > 0 && (
            <div className="callout callout--warning" role="status">
              <Icon name="alert" />
              <div className="callout-body">
                <span className="callout-title">{plural(scan.readErrors, "erreur de lecture", "erreurs de lecture")}</span>
                <span>Le disque semble rayé : l'analyse peut être longue. Un nettoyage du disque aide souvent.</span>
              </div>
            </div>
          )}

          <div className="scan-actions">
            <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={scan.stopping}>
              {scan.stopping ? <Spinner /> : <Icon name="stop" />}
              {scan.stopping ? "Arrêt en cours…" : "Arrêter l'analyse"}
            </button>
          </div>
        </section>
      )}

      {scan?.status === "failed" && (
        <section className="card scan-status" aria-label="Analyse du disque">
          <div className="scan-head" role="alert">
            <span className="scan-head-icon scan-head-icon--danger">
              <Icon name={scan.errorCode === "cancelled" ? "stop" : "alert"} />
            </span>
            <div className="scan-head-text">
              <span className="scan-head-title">
                {scan.errorCode === "cancelled"
                  ? "Analyse arrêtée"
                  : scan.errorCode === "protected"
                    ? scan.error
                    : "Analyse impossible"}
              </span>
              <span className="muted">
                {scan.errorCode === "protected"
                  ? "Rien n'a été copié. Contourner la protection d'un disque est interdit (article L335-3-1 du Code de la propriété intellectuelle). Retire ce disque et passe au suivant."
                  : scan.error}
              </span>
            </div>
          </div>

          {scan.errorDetail && (
            <details className="disclosure">
              <summary>Détails techniques</summary>
              <pre className="scan-detail">{scan.errorDetail}</pre>
            </details>
          )}

          {canStart && scan.errorCode !== "protected" && (
            <div className="scan-actions">
              <button type="button" className="btn btn-primary" onClick={() => onStart(true)}>
                <Icon name="refresh" />
                Réessayer l'analyse
              </button>
            </div>
          )}
        </section>
      )}

      {scan?.status === "done" && canStart && (
        <div className="scan-done">
          <span className="scan-done-label">
            <Icon name="checkCircle" />
            Disque analysé
            {scan.elapsedSeconds ? ` en ${formatDuration(scan.elapsedSeconds)}` : ""}
          </span>
          <button type="button" className="link-button" onClick={() => onStart(true)}>
            <Icon name="refresh" />
            Analyser à nouveau
          </button>
        </div>
      )}

      {!scan && canStart && (
        <section className="card">
          <div className="empty-state">
            <p>Le disque n'a pas encore été analysé. L'analyse lit la liste des titres et des pistes.</p>
            <button type="button" className="btn btn-primary btn-lg" onClick={() => onStart(false)}>
              <Icon name="search" />
              {startLabel}
            </button>
          </div>
        </section>
      )}
    </>
  );
}

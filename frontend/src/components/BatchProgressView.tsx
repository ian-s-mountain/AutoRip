import { useEffect } from "react";
import type { StreamConnection } from "../api/client";
import { fileName, formatEndTime, formatRemaining, plural } from "../format";
import type { BatchItemState } from "../hooks/useBatchProgress";
import { Icon, Spinner } from "./Icon";

export type { BatchItemState };

interface Props {
  items: BatchItemState[];
  batchDone: boolean;
  connection: StreamConnection;
  /** Shown while the batch runs; omitted = no cancel button. */
  onCancel?: () => void;
  cancelling?: boolean;
  /** Shown once the batch is over. */
  onDismiss?: () => void;
}

function clampPercent(p: number): number {
  return Math.max(0, Math.min(100, Math.round(p)));
}

function LiveIndicator({ connection }: { connection: StreamConnection }) {
  if (connection === "live") {
    return (
      <span className="live-indicator live-indicator--live">
        <span className="dot pulsing" /> En direct
      </span>
    );
  }
  return (
    <span className="live-indicator live-indicator--waiting">
      <Spinner size={14} />
      {connection === "connecting" ? "Connexion…" : "Reconnexion…"}
    </span>
  );
}

function RowIcon({ item, batchDone }: { item: BatchItemState; batchDone: boolean }) {
  switch (item.status) {
    case "done":
      return (
        <span className="batch-row-icon batch-row-icon--done">
          <Icon name="check" label="Terminé" />
        </span>
      );
    case "failed":
      return (
        <span className="batch-row-icon batch-row-icon--failed">
          <Icon name="x" label="Échec" />
        </span>
      );
    case "ripping":
      return (
        <span className="batch-row-icon batch-row-icon--ripping">
          {batchDone ? <Icon name="x" label="Interrompu" /> : <Spinner label="En cours" />}
        </span>
      );
    default:
      return (
        <span className="batch-row-icon">
          <Icon name="clock" label={batchDone ? "Non traité" : "En attente"} />
        </span>
      );
  }
}

function BatchRow({ item, batchDone }: { item: BatchItemState; batchDone: boolean }) {
  const current = item.status === "ripping" && !batchDone;
  return (
    <li className={`batch-row${current ? " is-current" : ""}`}>
      <RowIcon item={item} batchDone={batchDone} />
      <span className="batch-row-label" title={item.label}>
        {item.label}
      </span>
      <span className="batch-row-status">
        {item.status === "done" && "Terminé"}
        {item.status === "failed" && <span className="error-text">Échec</span>}
        {item.status === "ripping" && (batchDone ? "Interrompu" : `${clampPercent(item.percent)} %`)}
        {item.status === "queued" && (batchDone ? "Non traité" : "En attente")}
      </span>
      {current && (
        <div className="progress progress--thin" aria-hidden="true">
          <div className="progress-fill" style={{ width: `${clampPercent(item.percent)}%` }} />
        </div>
      )}
      {item.status === "done" && item.outputPath && (
        <span className="batch-row-detail mono" title={item.outputPath}>
          {fileName(item.outputPath)}
        </span>
      )}
      {item.status === "failed" && item.error && <span className="batch-row-detail error-text">{item.error}</span>}
    </li>
  );
}

/** Progress of a rip batch (one film, several episodes or CD tracks). Presentation only: data comes from useBatchProgress. */
export function BatchProgressView({ items, batchDone, connection, onCancel, cancelling, onDismiss }: Props) {
  const total = items[0]?.total ?? items.length;
  const finishedCount = items.filter((i) => i.status === "done" || i.status === "failed").length;
  const doneCount = items.filter((i) => i.status === "done").length;
  const failedCount = items.filter((i) => i.status === "failed").length;
  const current = batchDone ? undefined : items.find((i) => i.status === "ripping");
  const multi = total > 1;
  const percent = current ? clampPercent(current.percent) : 0;
  const overall = total > 0 ? clampPercent((finishedCount * 100 + (current ? current.percent : 0)) / total) : 0;

  // Tab title: progress readable from another tab or from the Safari tab bar.
  useEffect(() => {
    const previous = document.title;
    if (!batchDone && current) {
      document.title = `${percent} % · ${current.label} — AutoRip`;
    } else if (batchDone && items.length > 0) {
      document.title = `${failedCount > 0 ? "Rip terminé avec erreurs" : "Rip terminé"} — AutoRip`;
    }
    return () => {
      document.title = previous;
    };
  }, [batchDone, current?.label, percent, failedCount, items.length]);

  // ---- Batch over -------------------------------------------------------
  if (batchDone) {
    if (items.length === 0) {
      return (
        <div className="batch">
          <div className="callout callout--info">
            <Icon name="info" />
            <div className="callout-body">Ce rip n'existe plus sur le serveur.</div>
          </div>
          {onDismiss && (
            <div className="batch-actions">
              <button type="button" className="btn btn-primary" onClick={onDismiss}>
                Retour
              </button>
            </div>
          )}
        </div>
      );
    }

    const allFailed = failedCount > 0 && doneCount === 0;
    const tone = failedCount === 0 ? "success" : allFailed ? "danger" : "warning";
    const title = failedCount === 0 ? "Rip terminé" : allFailed ? "Le rip a échoué" : "Rip terminé avec des erreurs";
    const single = !multi ? items[0] : undefined;
    let sub: string;
    if (single) {
      sub = single.label;
    } else if (failedCount === 0) {
      sub = `${plural(doneCount, "élément rippé", "éléments rippés")} sur ${total}.`;
    } else {
      sub = `${doneCount} réussi${doneCount > 1 ? "s" : ""}, ${plural(failedCount, "échec", "échecs")} sur ${total}.`;
    }

    return (
      <div className="batch">
        <div className="rip-result" role="status">
          <span className={`rip-result-icon rip-result-icon--${tone}`}>
            <Icon name={failedCount === 0 ? "check" : allFailed ? "x" : "alert"} />
          </span>
          <div>
            <h2 className="rip-hero-title">{title}</h2>
            <p className="rip-hero-sub">{sub}</p>
          </div>
        </div>

        {single?.status === "done" && single.outputPath && (
          <div className="callout callout--success">
            <Icon name="folder" />
            <div className="callout-body">
              <span className="callout-title">Enregistré dans la bibliothèque</span>
              <span className="mono" style={{ overflowWrap: "anywhere" }}>
                {single.outputPath}
              </span>
            </div>
          </div>
        )}
        {single?.status === "failed" && single.error && (
          <div className="callout callout--danger">
            <Icon name="alert" />
            <div className="callout-body">{single.error}</div>
          </div>
        )}

        {multi && (
          <ul className="batch-list" aria-label="Éléments du rip">
            {items.map((item) => (
              <BatchRow key={item.jobId} item={item} batchDone />
            ))}
          </ul>
        )}

        <p className="muted">
          <Icon name="eject" /> Le disque a été éjecté.
        </p>

        {onDismiss && (
          <div className="batch-actions">
            <button type="button" className="btn btn-primary btn-lg" onClick={onDismiss}>
              <Icon name="disc" />
              Ripper un autre disque
            </button>
          </div>
        )}
      </div>
    );
  }

  // ---- Batch running ----------------------------------------------------
  const eta = current ? formatRemaining(current.etaSeconds) : "";
  const endTime = current ? formatEndTime(current.etaSeconds) : "";

  return (
    <div className="batch">
      <div className="batch-top">
        <span className="batch-heading">
          {cancelling ? "Annulation du rip…" : multi ? `Rip en cours · ${finishedCount + (current ? 1 : 0)} sur ${total}` : "Rip en cours"}
        </span>
        <LiveIndicator connection={connection} />
      </div>

      {connection === "reconnecting" && (
        <div className="callout callout--warning" role="status">
          <Icon name="alert" />
          <div className="callout-body">
            Liaison avec le serveur perdue, reconnexion automatique. Le rip continue sur le serveur.
          </div>
        </div>
      )}

      {current ? (
        <div className="rip-hero">
          <h2 className="rip-hero-title">{current.label}</h2>
          <div className="rip-figures">
            <span className="rip-percent">
              {percent}
              <small>%</small>
            </span>
            {eta ? (
              <span className="rip-eta">
                <Icon name="clock" />
                {eta}
                {endTime && <span className="muted"> · {endTime}</span>}
              </span>
            ) : (
              <span className="rip-eta muted">Calcul du temps restant…</span>
            )}
          </div>
          <div
            className="progress progress--lg"
            role="progressbar"
            aria-label={`Progression de ${current.label}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            aria-valuetext={eta ? `${percent} %, ${eta}` : `${percent} %`}
          >
            <div className="progress-fill" style={{ width: `${percent}%` }} />
          </div>
        </div>
      ) : (
        <div className="rip-result">
          <span className="rip-result-icon drive-icon--muted">
            <Spinner />
          </span>
          <div>
            <h2 className="rip-hero-title">Préparation du rip…</h2>
            <p className="rip-hero-sub">
              {connection === "live" ? "Démarrage de l'élément suivant." : "Récupération de l'état du rip."}
            </p>
          </div>
        </div>
      )}

      {multi && (
        <div className="overall">
          <div
            className="progress progress--thin"
            role="progressbar"
            aria-label="Progression de l'ensemble du rip"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={overall}
          >
            <div className="progress-fill progress-fill--success" style={{ width: `${overall}%` }} />
          </div>
          <div className="overall-meta">
            <span>Ensemble du disque</span>
            <span>
              {finishedCount}/{total} terminé{finishedCount > 1 ? "s" : ""}
              {failedCount > 0 ? ` · ${plural(failedCount, "échec", "échecs")}` : ""}
            </span>
          </div>
        </div>
      )}

      {multi && (
        <ul className="batch-list" aria-label="Éléments du rip">
          {items.map((item) => (
            <BatchRow key={item.jobId} item={item} batchDone={false} />
          ))}
        </ul>
      )}

      {onCancel && (
        <div className="batch-actions">
          <button type="button" className="btn btn-danger" onClick={onCancel} disabled={cancelling}>
            {cancelling ? <Spinner /> : <Icon name="stop" />}
            {cancelling ? "Annulation…" : "Annuler le rip"}
          </button>
        </div>
      )}
    </div>
  );
}

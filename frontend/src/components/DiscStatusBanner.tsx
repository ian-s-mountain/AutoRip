import type { ReactNode } from "react";
import type { DiscKind, DriveActivity } from "../api/client";
import { Icon, Spinner } from "./Icon";

interface Props {
  present: boolean;
  kind?: DiscKind | null;
  activity: DriveActivity;
  /** True when the analysis found a protected disc, which AutoRip refuses. */
  refused?: boolean;
  /** True until the first status answer arrived. */
  loading?: boolean;
  /** Set when the last status poll failed (backend unreachable). */
  connectionError?: string | null;
}

type Tone = "idle" | "ready" | "busy" | "error";

interface View {
  tone: Tone;
  visual: ReactNode;
  title: string;
  sub: string;
  badge?: ReactNode;
}

function kindName(kind: DiscKind | null | undefined): string {
  return kind === "audio-cd" ? "CD audio" : kind === "dvd" ? "DVD" : "Disque";
}

function describe({ present, kind, activity, refused, loading, connectionError }: Props): View {
  if (connectionError) {
    return {
      tone: "error",
      visual: (
        <span className="drive-icon drive-icon--danger">
          <Icon name="plug" />
        </span>
      ),
      title: "Serveur injoignable",
      sub: "Nouvelle tentative automatique toutes les 5 secondes…",
      badge: (
        <span className="badge badge--danger">
          <span className="dot pulsing" /> Hors ligne
        </span>
      ),
    };
  }
  if (loading) {
    return {
      tone: "idle",
      visual: (
        <span className="drive-icon drive-icon--muted">
          <Spinner />
        </span>
      ),
      title: "Connexion au lecteur…",
      sub: "Lecture de l'état du lecteur sur le serveur.",
    };
  }
  if (activity === "ripping") {
    return {
      tone: "busy",
      visual: <span className="disc-art is-spinning" />,
      title: `${kindName(kind)} en cours de rip`,
      sub: "Le lecteur est occupé jusqu'à la fin du rip.",
      badge: (
        <span className="badge badge--accent">
          <span className="dot pulsing" /> Rip en cours
        </span>
      ),
    };
  }
  if (activity === "scanning") {
    return {
      tone: "busy",
      visual: <span className="disc-art is-spinning" />,
      title: "Analyse du disque…",
      sub: "Lecture des titres et des pistes, cela peut prendre une minute.",
      badge: (
        <span className="badge badge--accent">
          <span className="dot pulsing" /> Analyse
        </span>
      ),
    };
  }
  if (!present) {
    return {
      tone: "idle",
      visual: <span className="disc-art is-empty" />,
      title: "Aucun disque",
      sub: "Insérez un DVD ou un CD audio dans le lecteur.",
      badge: <span className="badge">Lecteur vide</span>,
    };
  }
  if (refused) {
    return {
      tone: "error",
      visual: <span className="disc-art is-muted" />,
      title: "Disque protégé",
      sub: "AutoRip ne copie que les disques sans protection.",
      badge: <span className="badge badge--danger">Refusé</span>,
    };
  }
  if (kind === "unknown") {
    return {
      tone: "idle",
      visual: <span className="disc-art is-muted" />,
      title: "Disque non reconnu",
      sub: "Ce n'est ni un DVD vidéo ni un CD audio.",
      badge: <span className="badge badge--warning">Inconnu</span>,
    };
  }
  return {
    tone: "ready",
    visual: <span className="disc-art" />,
    title: `${kindName(kind)} dans le lecteur`,
    sub: kind === "audio-cd" ? "Rip en FLAC, rangé par artiste et album." : "Rip en MKV, rangé dans la bibliothèque Jellyfin.",
    badge: (
      <span className="badge badge--success">
        <Icon name="check" /> Prêt
      </span>
    ),
  };
}

/** Drive state at the top of the Rip page: no disc, disc ready, analysis or rip running, server unreachable. */
export function DiscStatusBanner(props: Props) {
  const view = describe(props);
  return (
    <section className={`drive-status drive-status--${view.tone}`} role="status" aria-live="polite" aria-label="État du lecteur">
      {view.visual}
      <div className="drive-text">
        <h1 className="drive-title">{view.title}</h1>
        <p className="drive-sub">{view.sub}</p>
      </div>
      {view.badge}
    </section>
  );
}

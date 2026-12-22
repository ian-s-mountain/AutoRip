/**
 * DEMO MODE ONLY (development). Open the dev server with `?demo` for the
 * gallery of component states, or `?demo=<scenario>` for the whole
 * application running against a fake server (see mockServer.ts).
 * main.tsx loads this module only when import.meta.env.DEV is true, so it
 * never reaches the production bundle.
 */
import { StrictMode, type ReactNode } from "react";
import type { Root } from "react-dom/client";
import type { ScanState } from "../api/client";
import { App } from "../App";
import { BatchProgressView, type BatchItemState } from "../components/BatchProgressView";
import { DiscStatusBanner } from "../components/DiscStatusBanner";
import { ScanStatusPanel } from "../components/ScanStatusPanel";
import { installMockServer, SCENARIOS, type Scenario } from "./mockServer";
import "./demo.css";

function DemoBar({ current }: { current: string }) {
  return (
    <nav className="demo-bar" aria-label="Démonstration">
      <strong>Démo</strong>
      <a href="?demo" aria-current={current === "" ? "page" : undefined}>
        Galerie des états
      </a>
      {SCENARIOS.map((s) => (
        <a key={s.id} href={`?demo=${s.id}`} aria-current={current === s.id ? "page" : undefined}>
          {s.label}
        </a>
      ))}
      <a href="/">Quitter</a>
    </nav>
  );
}

// ---------------------------------------------------------------------------
// Gallery: each component with fake props
// ---------------------------------------------------------------------------

const noop = () => {};

function scan(p: Partial<ScanState<unknown>>): ScanState<unknown> {
  return {
    status: "scanning",
    kind: "dvd",
    startedAt: null,
    finishedAt: null,
    elapsedSeconds: 83,
    timeoutSeconds: 600,
    readErrors: 0,
    stopping: false,
    error: null,
    errorCode: null,
    errorDetail: null,
    ...p,
  };
}

function item(i: number, total: number, p: Partial<BatchItemState>): BatchItemState {
  return {
    jobId: `g-${i}`,
    index: i,
    total,
    label: "Mariage de Claire et Paul",
    status: "queued",
    percent: 0,
    etaSeconds: null,
    outputPath: null,
    error: null,
    ...p,
  };
}

const FILM_PATH = "/media/Films/Mariage de Claire et Paul (2001) [DVDRip].mkv";

const series = (): BatchItemState[] => [
  item(0, 5, { label: "Épisode 1 — Vacances en famille", status: "done", percent: 100, outputPath: "/media/Series/Vacances en famille/Saison 01/Vacances en famille - S01E01 [DVDRip].mkv" }),
  item(1, 5, { label: "Épisode 2 — Vacances en famille", status: "failed", error: "HandBrake s'est arrêté (code 3) : erreur de lecture." }),
  item(2, 5, { label: "Épisode 3 — Vacances en famille", status: "ripping", percent: 64, etaSeconds: 312 }),
  item(3, 5, { label: "Épisode 4 — Vacances en famille" }),
  item(4, 5, { label: "Épisode 5 — Vacances en famille" }),
];

const cdDone = (): BatchItemState[] =>
  ["La Javanaise", "Le Poinçonneur des Lilas", "Elisa", "Initials B.B."].map((t, i) =>
    item(i, 4, { label: `0${i + 1}. ${t}`, status: "done", percent: 100, outputPath: `/media/Musique/Serge Gainsbourg/Initials SG (1987)/0${i + 1} - ${t}.flac` })
  );

function Case({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="demo-case">
      <h3 className="demo-case-title">{title}</h3>
      {children}
    </div>
  );
}

function Gallery() {
  return (
    <div className="app-main demo-gallery">
      <header className="page-header">
        <h1>Galerie des états</h1>
        <p>Chaque composant d'affichage avec des données factices. Les scénarios en haut lancent l'application complète.</p>
      </header>

      <h2 className="demo-section">État du lecteur</h2>
      <Case title="Connexion">
        <DiscStatusBanner present={false} activity="idle" loading />
      </Case>
      <Case title="Lecteur vide">
        <DiscStatusBanner present={false} activity="idle" />
      </Case>
      <Case title="DVD prêt">
        <DiscStatusBanner present kind="dvd" activity="idle" />
      </Case>
      <Case title="CD audio prêt">
        <DiscStatusBanner present kind="audio-cd" activity="idle" />
      </Case>
      <Case title="Disque non reconnu">
        <DiscStatusBanner present kind="unknown" activity="idle" />
      </Case>
      <Case title="Disque protégé">
        <DiscStatusBanner present kind="dvd" activity="idle" refused />
      </Case>
      <Case title="Analyse en cours">
        <DiscStatusBanner present kind="dvd" activity="scanning" />
      </Case>
      <Case title="Rip en cours">
        <DiscStatusBanner present kind="dvd" activity="ripping" />
      </Case>
      <Case title="Serveur injoignable">
        <DiscStatusBanner present={false} activity="idle" connectionError="Failed to fetch" />
      </Case>

      <h2 className="demo-section">Analyse du disque</h2>
      <Case title="En cours">
        <ScanStatusPanel scan={scan({})} requestError={null} canStart={false} startLabel="" onStart={noop} onCancel={noop} />
      </Case>
      <Case title="Disque abîmé (erreurs de lecture)">
        <ScanStatusPanel scan={scan({ elapsedSeconds: 247, readErrors: 37 })} requestError={null} canStart={false} startLabel="" onStart={noop} onCancel={noop} />
      </Case>
      <Case title="Arrêt demandé">
        <ScanStatusPanel scan={scan({ stopping: true })} requestError={null} canStart={false} startLabel="" onStart={noop} onCancel={noop} />
      </Case>
      <Case title="Échec">
        <ScanStatusPanel
          scan={scan({
            status: "failed",
            elapsedSeconds: 280,
            errorCode: "damaged",
            error: "Le disque semble abîmé : trop d'erreurs de lecture. Nettoie-le puis réessaie.",
            errorDetail: "libdvdread: Error reading from sector 1284532: Input/output error\nHandBrakeCLI exited with code 3",
          })}
          requestError={null}
          canStart
          startLabel=""
          onStart={noop}
          onCancel={noop}
        />
      </Case>
      <Case title="Disque protégé, refusé">
        <ScanStatusPanel
          scan={scan({
            status: "failed",
            errorCode: "protected",
            error: "Disque protégé : AutoRip ne copie que les disques sans protection.",
            errorDetail: "Protection annoncée par le lecteur (type 1).",
          })}
          requestError={null}
          canStart
          startLabel=""
          onStart={noop}
          onCancel={noop}
        />
      </Case>
      <Case title="Arrêtée à la demande">
        <ScanStatusPanel
          scan={scan({ status: "failed", errorCode: "cancelled", error: "Analyse arrêtée à ta demande." })}
          requestError={null}
          canStart
          startLabel=""
          onStart={noop}
          onCancel={noop}
        />
      </Case>
      <Case title="Terminée">
        <ScanStatusPanel scan={scan({ status: "done", elapsedSeconds: 47 })} requestError={null} canStart startLabel="" onStart={noop} onCancel={noop} />
      </Case>
      <Case title="Pas encore lancée (disque non reconnu)">
        <ScanStatusPanel scan={null} requestError={null} canStart startLabel="Analyser quand même ce disque" onStart={noop} onCancel={noop} />
      </Case>
      <Case title="Erreur de requête">
        <ScanStatusPanel
          scan={null}
          requestError="Le serveur AutoRip ne répond pas (redémarrage en cours ?). Nouvelle tentative automatique…"
          canStart={false}
          startLabel=""
          onStart={noop}
          onCancel={noop}
        />
      </Case>

      <h2 className="demo-section">Suivi d'un rip</h2>
      <Case title="Film en cours">
        <div className="card">
          <BatchProgressView
            items={[item(0, 1, { status: "ripping", percent: 42, etaSeconds: 3_130 })]}
            batchDone={false}
            connection="live"
            onCancel={noop}
          />
        </div>
      </Case>
      <Case title="Connexion au flux (juste après un rechargement)">
        <div className="card">
          <BatchProgressView items={[]} batchDone={false} connection="connecting" onCancel={noop} />
        </div>
      </Case>
      <Case title="Liaison perdue, reconnexion">
        <div className="card">
          <BatchProgressView
            items={[item(0, 1, { status: "ripping", percent: 71, etaSeconds: 1_520 })]}
            batchDone={false}
            connection="reconnecting"
            onCancel={noop}
          />
        </div>
      </Case>
      <Case title="Série : plusieurs épisodes">
        <div className="card">
          <BatchProgressView items={series()} batchDone={false} connection="live" onCancel={noop} />
        </div>
      </Case>
      <Case title="Annulation en cours">
        <div className="card">
          <BatchProgressView
            items={[item(0, 1, { status: "ripping", percent: 12, etaSeconds: 4_800 })]}
            batchDone={false}
            connection="live"
            onCancel={noop}
            cancelling
          />
        </div>
      </Case>
      <Case title="Film terminé">
        <div className="card">
          <BatchProgressView
            items={[item(0, 1, { status: "done", percent: 100, outputPath: FILM_PATH })]}
            batchDone
            connection="live"
            onDismiss={noop}
          />
        </div>
      </Case>
      <Case title="CD terminé">
        <div className="card">
          <BatchProgressView items={cdDone()} batchDone connection="live" onDismiss={noop} />
        </div>
      </Case>
      <Case title="Série terminée avec des erreurs">
        <div className="card">
          <BatchProgressView
            items={series().map((i) => (i.status === "failed" ? i : { ...i, status: "done", percent: 100, outputPath: `/media/Series/Vacances en famille/${i.label}.mkv` }))}
            batchDone
            connection="live"
            onDismiss={noop}
          />
        </div>
      </Case>
      <Case title="Film en échec">
        <div className="card">
          <BatchProgressView
            items={[item(0, 1, { status: "failed", error: "Rip annulé à ta demande." })]}
            batchDone
            connection="live"
            onDismiss={noop}
          />
        </div>
      </Case>
      <Case title="Rip disparu du serveur">
        <div className="card">
          <BatchProgressView items={[]} batchDone connection="live" onDismiss={noop} />
        </div>
      </Case>
    </div>
  );
}

export function startDemo(root: Root, scenarioParam: string) {
  const scenario = SCENARIOS.find((s) => s.id === scenarioParam)?.id as Scenario | undefined;
  if (scenario) installMockServer(scenario);
  root.render(
    <StrictMode>
      <DemoBar current={scenario ?? ""} />
      {scenario ? <App /> : <Gallery />}
    </StrictMode>
  );
}

// `&onglet=historique` or `&onglet=metadonnees` opens that tab once the app is shown.
const TAB_PARAM = new URLSearchParams(window.location.search).get("onglet");
if (TAB_PARAM) {
  const label = TAB_PARAM === "historique" ? "Historique" : TAB_PARAM === "metadonnees" ? "Métadonnées" : null;
  if (label) {
    setTimeout(() => {
      [...document.querySelectorAll<HTMLButtonElement>(".nav-item")].find((b) => b.textContent?.trim() === label)?.click();
    }, 300);
  }
}

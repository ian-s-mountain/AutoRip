import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { api, type Job, type TmdbShow } from "../api/client";
import { Icon, type IconName } from "../components/Icon";
import { TmdbShowPicker } from "../components/TmdbShowPicker";

function showLabel(s: TmdbShow): string {
  return `${s.name}${s.year ? ` (${s.year})` : ""}`;
}

function formatSize(bytes: number | null): string {
  if (!bytes) return "—";
  const gb = bytes / 1024 ** 3;
  return gb >= 1
    ? `${gb.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} Go`
    : `${(bytes / 1024 ** 2).toLocaleString("fr-FR", { maximumFractionDigits: 0 })} Mo`;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString("fr-FR", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const STATUS: Record<Job["status"], { label: string; badge: string }> = {
  queued: { label: "En attente", badge: "" },
  ripping: { label: "En cours", badge: "badge--accent" },
  done: { label: "Terminé", badge: "badge--success" },
  failed: { label: "Échec", badge: "badge--danger" },
};

const TYPE: Record<Job["type"], { label: string; icon: IconName }> = {
  film: { label: "Film", icon: "film" },
  serie: { label: "Série", icon: "tv" },
  cd: { label: "CD audio", icon: "music" },
};

/** Épisode terminé dont le fichier attend encore dans Rip/ (pas encore rangé dans Séries). */
function isStaged(j: Job): boolean {
  return j.type === "serie" && j.status === "done" && !!j.outputPath && j.outputPath.includes("/Rip/");
}

function isFiled(j: Job): boolean {
  return j.type === "serie" && !!j.outputPath && j.outputPath.includes("/Séries/");
}

function JobName({ job: j }: { job: Job }) {
  if (j.type === "cd") {
    return (
      <>
        <span className="history-title">
          {j.trackNumber != null ? `${String(j.trackNumber).padStart(2, "0")}. ` : ""}
          {j.trackTitle || `Piste ${j.trackNumber}`}
        </span>
        <span className="history-sub">
          {j.albumArtist} — {j.name}
          {j.year ? ` (${j.year})` : ""}
        </span>
      </>
    );
  }
  return (
    <>
      <span className="history-title">
        {j.name}
        {j.year ? ` (${j.year})` : ""}
      </span>
      {j.type === "serie" && (
        <span className="history-sub">
          Saison {j.season} · épisode {j.episode}
          {j.episodeTitle ? ` · ${j.episodeTitle}` : ""}
          {isStaged(j) ? " · dans Rip/, à ranger" : isFiled(j) ? " · rangé dans Séries" : ""}
        </span>
      )}
    </>
  );
}

function EpisodeEditor({
  job,
  onSaved,
  onCancel,
}: {
  job: Job;
  onSaved: (j: Job) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(job.name);
  const [season, setSeason] = useState(String(job.season ?? 1));
  const [episode, setEpisode] = useState(String(job.episode ?? 1));
  const [title, setTitle] = useState(job.episodeTitle ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [info, setInfo] = useState<string | null>(null);

  /** Remplit le titre (et le nom de série) depuis TMDb, sans enregistrer : l'utilisateur valide. */
  async function fillFromTmdb(show: TmdbShow) {
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const eps = await api.tmdbEpisodes(show.id, Number(season));
      const ep = eps.find((x) => x.episode === Number(episode));
      if (!ep || !ep.title) {
        setError(`Pas de titre sur TMDb pour S${season}E${episode} de ${showLabel(show)}`);
      } else {
        setTitle(ep.title);
        setName(show.name);
        setInfo(
          ep.fallbackEnglish
            ? `Pas de titre français sur TMDb : titre anglais repris (${showLabel(show)})`
            : `Titre trouvé dans ${showLabel(show)} — vérifie puis Enregistrer`
        );
        setPicking(false);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const updated = await api.updateEpisode(job.id, {
        name,
        season: Number(season),
        episode: Number(episode),
        episodeTitle: title,
      });
      onSaved(updated);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <>
    <form onSubmit={save}>
      <div className="history-edit">
        <label>
          Série
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} required />
        </label>
        <label>
          Saison
          <input type="number" min={0} value={season} onChange={(e) => setSeason(e.target.value)} required />
        </label>
        <label>
          Épisode
          <input type="number" min={0} value={episode} onChange={(e) => setEpisode(e.target.value)} required />
        </label>
        <label>
          Titre de l'épisode
          <input type="text" value={title} placeholder="facultatif" onChange={(e) => setTitle(e.target.value)} />
        </label>
      </div>
      <div className="history-edit-buttons">
        <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
          <Icon name="check" /> Enregistrer
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel} disabled={busy}>
          Annuler
        </button>
        {!picking && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPicking(true)} disabled={busy}>
            <Icon name="search" /> Titre TMDb
          </button>
        )}
      </div>
      </form>
      {picking && (
        <TmdbShowPicker
          initialQuery={name}
          confirmLabel="Prendre le titre"
          busy={busy}
          onPick={(s) => void fillFromTmdb(s)}
          onCancel={() => setPicking(false)}
        />
      )}
      {info && <div className="history-msg">{info}</div>}
      {error && <div className="history-msg history-msg--error">{error}</div>}
    </>
  );
}

/** Une série dont des épisodes attendent dans Rip/ : renommer la série, tout ranger. */
function StagedSeries({
  name,
  episodes,
  onChanged,
}: {
  name: string;
  episodes: Job[];
  onChanged: () => void;
}) {
  const [renaming, setRenaming] = useState(false);
  const [newName, setNewName] = useState(name);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; error: boolean } | null>(null);
  const [picking, setPicking] = useState(false);

  /** Titres de tous les épisodes (et nom de série) depuis la série TMDb choisie. */
  async function applyTmdb(show: TmdbShow) {
    setBusy(true);
    setMsg(null);
    try {
      const seasons = [...new Set(episodes.map((e) => e.season ?? 1))];
      const bySeason = new Map<number, Awaited<ReturnType<typeof api.tmdbEpisodes>>>();
      for (const s of seasons) {
        bySeason.set(s, await api.tmdbEpisodes(show.id, s).catch(() => []));
      }
      let found = 0;
      let english = 0;
      const missing: string[] = [];
      for (const ep of episodes) {
        const t = bySeason.get(ep.season ?? 1)?.find((x) => x.episode === ep.episode);
        if (t?.title) {
          await api.updateEpisode(ep.id, { name: show.name, episodeTitle: t.title });
          found++;
          if (t.fallbackEnglish) english++;
        } else {
          await api.updateEpisode(ep.id, { name: show.name });
          missing.push(`S${ep.season}E${ep.episode}`);
        }
      }
      setPicking(false);
      setMsg({
        text:
          `${found} titre(s) trouvé(s) dans ${showLabel(show)}` +
          (english ? `, dont ${english} en anglais faute de traduction` : "") +
          (missing.length ? ` ; sans titre : ${missing.join(", ")}` : "") +
          ". Vérifie avant de ranger.",
        error: missing.length > 0,
      });
      onChanged();
    } catch (err) {
      setMsg({ text: (err as Error).message, error: true });
    } finally {
      setBusy(false);
    }
  }

  async function rename(e: FormEvent) {
    e.preventDefault();
    const target = newName.trim();
    if (!target || target === name) {
      setRenaming(false);
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      for (const ep of episodes) await api.updateEpisode(ep.id, { name: target });
      setRenaming(false);
      onChanged();
    } catch (err) {
      setMsg({ text: (err as Error).message, error: true });
    } finally {
      setBusy(false);
    }
  }

  async function rangerTout() {
    setBusy(true);
    setMsg(null);
    try {
      const { results } = await api.rangerSerie(name);
      const failed = results.filter((r) => !r.ok);
      const ok = results.length - failed.length;
      setMsg(
        failed.length === 0
          ? { text: `${ok} épisode(s) rangé(s) dans Séries/${name}/`, error: false }
          : {
              text: `${ok} rangé(s), ${failed.length} refusé(s) : ${[...new Set(failed.map((f) => f.error))].join(" ; ")}`,
              error: true,
            }
      );
      onChanged();
    } catch (err) {
      setMsg({ text: (err as Error).message, error: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="history-staged">
      <div className="history-text">
        {renaming ? (
          <form onSubmit={rename} className="history-edit-buttons">
            <input type="text" value={newName} onChange={(e) => setNewName(e.target.value)} autoFocus />
            <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
              <Icon name="check" /> Renommer
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRenaming(false)} disabled={busy}>
              Annuler
            </button>
          </form>
        ) : (
          <>
            <span className="history-title">{name}</span>
            <span className="history-sub">{episodes.length} épisode(s) dans Rip/</span>
          </>
        )}
        {picking && (
          <TmdbShowPicker
            initialQuery={name}
            confirmLabel="Appliquer à tous les épisodes"
            busy={busy}
            onPick={(s) => void applyTmdb(s)}
            onCancel={() => setPicking(false)}
          />
        )}
        {msg && <div className={`history-msg ${msg.error ? "history-msg--error" : ""}`}>{msg.text}</div>}
      </div>
      {!renaming && !picking && (
        <div className="history-actions">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPicking(true)} disabled={busy}>
            <Icon name="search" /> Titres TMDb
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setRenaming(true)} disabled={busy}>
            Renommer la série
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={rangerTout} disabled={busy}>
            <Icon name="folder" /> Tout ranger dans Séries
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * `active`: the tab is visible. The page stays mounted while hidden (see
 * App), so it reloads the list each time it is shown — otherwise it kept
 * the list from the first page load and never showed later rips.
 */
export function HistoryPage({ active = true }: { active?: boolean }) {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rowError, setRowError] = useState<{ id: string; text: string } | null>(null);

  const reload = useCallback(() => {
    return api
      .listJobs()
      .then((list) => {
        setJobs(list);
        setError(null);
      })
      .catch((err) => setError((err as Error).message));
  }, []);

  useEffect(() => {
    if (active) void reload();
  }, [active, reload]);

  const stagedBySeries = useMemo(() => {
    const groups = new Map<string, Job[]>();
    for (const j of jobs.filter(isStaged)) {
      groups.set(j.name, [...(groups.get(j.name) ?? []), j]);
    }
    return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b, "fr"));
  }, [jobs]);

  function replaceJob(updated: Job) {
    setJobs((list) => list.map((j) => (j.id === updated.id ? updated : j)));
  }

  async function ranger(j: Job) {
    setBusyId(j.id);
    setRowError(null);
    try {
      replaceJob(await api.rangerEpisode(j.id));
    } catch (err) {
      setRowError({ id: j.id, text: (err as Error).message });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="page">
      <header className="page-header">
        <h1>Historique</h1>
        <p>Les 100 derniers rips, du plus récent au plus ancien.</p>
      </header>

      {error && (
        <div className="callout callout--danger" role="alert">
          <Icon name="alert" />
          <div className="callout-body">Historique indisponible : {error}</div>
        </div>
      )}

      {stagedBySeries.length > 0 && (
        <section className="card history-card" aria-label="Séries à ranger">
          <h2 className="history-title">À ranger dans Séries</h2>
          <p className="history-sub">
            Corrige au besoin le nom, la saison, l'épisode ou le titre (bouton « Modifier » dans la liste), puis
            range : les fichiers vont dans Séries/&lt;Nom&gt;/Saison XX/. Un fichier déjà présent n'est jamais
            écrasé.
          </p>
          {stagedBySeries.map(([name, eps]) => (
            <StagedSeries key={name} name={name} episodes={eps} onChanged={() => void reload()} />
          ))}
        </section>
      )}

      <section className="card history-card" aria-label="Liste des rips">
        <table className="history-table">
          <thead>
            <tr>
              <th scope="col">Titre</th>
              <th scope="col">Type</th>
              <th scope="col">Statut</th>
              <th scope="col" className="num">
                Taille
              </th>
              <th scope="col">Date</th>
              <th scope="col" className="col-actions">
                <span className="visually-hidden">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {jobs.map((j) => (
              <tr key={j.id}>
                <td className="col-name">
                  <div className="history-name">
                    <span className="media-icon" title={TYPE[j.type]?.label}>
                      <Icon name={TYPE[j.type]?.icon ?? "disc"} />
                    </span>
                    <div className="history-text">
                      {editing === j.id ? (
                        <EpisodeEditor
                          job={j}
                          onCancel={() => setEditing(null)}
                          onSaved={(u) => {
                            replaceJob(u);
                            setEditing(null);
                          }}
                        />
                      ) : (
                        <JobName job={j} />
                      )}
                      {rowError?.id === j.id && (
                        <div className="history-msg history-msg--error">{rowError.text}</div>
                      )}
                    </div>
                  </div>
                </td>
                <td className="col-type">{TYPE[j.type]?.label ?? j.type}</td>
                <td className="col-status">
                  <span className={`badge ${STATUS[j.status].badge}`} title={j.error ?? undefined}>
                    {STATUS[j.status].label}
                  </span>
                </td>
                <td className="num">{formatSize(j.sizeBytes)}</td>
                <td className="date">{formatDate(j.createdAt)}</td>
                <td className="col-actions">
                  {isStaged(j) && editing !== j.id && (
                    <div className="history-actions">
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setEditing(j.id)}
                        disabled={busyId === j.id}
                      >
                        Modifier
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => void ranger(j)}
                        disabled={busyId === j.id}
                        title="Déplacer dans Séries/<Nom>/Saison XX/"
                      >
                        <Icon name="folder" /> Ranger
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {jobs.length === 0 && !error && (
          <div className="history-empty">
            <p className="muted">Aucun rip pour l'instant. Ils apparaîtront ici dès le premier disque.</p>
          </div>
        )}
      </section>
    </div>
  );
}

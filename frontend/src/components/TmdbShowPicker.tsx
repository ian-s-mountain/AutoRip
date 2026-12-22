import { type FormEvent, useEffect, useState } from "react";
import { api, type TmdbShow } from "../api/client";
import { Icon } from "./Icon";

/**
 * Cherche une série sur TMDb (titres en français) et laisse choisir la bonne :
 * un même nom peut désigner plusieurs séries (MacGyver 1985 / 2016).
 */
export function TmdbShowPicker({
  initialQuery,
  confirmLabel,
  busy = false,
  onPick,
  onCancel,
}: {
  initialQuery: string;
  confirmLabel: string;
  busy?: boolean;
  onPick: (show: TmdbShow) => void;
  onCancel: () => void;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [shows, setShows] = useState<TmdbShow[] | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function search(e?: FormEvent) {
    e?.preventDefault();
    if (!query.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const list = await api.tmdbShows(query.trim());
      setShows(list);
      setSelected(list[0]?.id ?? null);
      if (list.length === 0) setError("Aucune série trouvée sur TMDb");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void search();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const chosen = shows?.find((s) => s.id === selected) ?? null;

  return (
    <div className="tmdb-picker">
      <form onSubmit={search} className="history-edit-buttons">
        <input type="text" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Série à chercher" />
        <button type="submit" className="btn btn-secondary btn-sm" disabled={loading || busy}>
          <Icon name="search" /> Chercher
        </button>
      </form>
      {shows && shows.length > 0 && (
        <div className="history-edit-buttons">
          <select
            value={selected ?? ""}
            onChange={(e) => setSelected(Number(e.target.value))}
            aria-label="Série TMDb"
          >
            {shows.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
                {s.year ? ` (${s.year})` : ""}
                {s.originalName ? ` — ${s.originalName}` : ""}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={!chosen || busy}
            onClick={() => chosen && onPick(chosen)}
          >
            <Icon name="check" /> {confirmLabel}
          </button>
        </div>
      )}
      <div className="history-edit-buttons">
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel} disabled={busy}>
          Fermer
        </button>
        {loading && <span className="history-msg">Recherche sur TMDb…</span>}
      </div>
      {error && <div className="history-msg history-msg--error">{error}</div>}
    </div>
  );
}

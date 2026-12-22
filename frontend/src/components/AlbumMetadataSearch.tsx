import { useEffect, useState } from "react";
import { api, type MusicBrainzRelease } from "../api/client";
import { Icon, Spinner } from "./Icon";

interface Props {
  discId: string;
  onPick: (release: MusicBrainzRelease) => void;
}

export function AlbumMetadataSearch({ discId, onPick }: Props) {
  const [results, setResults] = useState<MusicBrainzRelease[]>([]);
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [picked, setPicked] = useState<MusicBrainzRelease | null>(null);

  async function search() {
    setSearching(true);
    try {
      const { results } = await api.searchMusicBrainz(discId);
      setResults(results);
    } catch {
      setResults([]);
    } finally {
      setSearching(false);
      setSearched(true);
    }
  }

  useEffect(() => {
    setPicked(null);
    setResults([]);
    setSearched(false);
    void search();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [discId]);

  function pick(r: MusicBrainzRelease) {
    setPicked(r);
    setResults([]);
    onPick(r);
  }

  return (
    <div className="field">
      <span className="field-label">Reconnaissance automatique (MusicBrainz)</span>
      <div aria-live="polite">
        {searching && (
          <p className="muted field-row">
            <Spinner /> Recherche de ce disque sur MusicBrainz…
          </p>
        )}
        {picked && (
          <span className="chosen">
            <Icon name="check" />
            {picked.artist} — {picked.title} {picked.year ? `(${picked.year})` : ""}
          </span>
        )}
        {!searching && searched && results.length === 0 && !picked && (
          <p className="muted">Disque inconnu de MusicBrainz : utilise la recherche ci-dessous ou remplis l'album à la main.</p>
        )}
      </div>
      {!searching && results.length > 0 && (
        <>
          <p className="field-hint">
            {results.length > 1 ? `${results.length} éditions trouvées, choisis la bonne :` : "Édition trouvée, clique pour l'utiliser :"}
          </p>
          <ul className="search-results">
            {results.map((r) => (
              <li key={r.releaseId}>
                <button type="button" className="result-button" onClick={() => pick(r)}>
                  <span className="result-thumb" aria-hidden="true">
                    <Icon name="music" />
                  </span>
                  <span className="result-text">
                    <span className="result-title">
                      {r.artist} — {r.title}
                    </span>
                    <span className="result-sub">
                      {r.year ? `${r.year} · ` : ""}
                      {r.tracks.length} pistes
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <div>
        <button type="button" className="link-button" onClick={search} disabled={searching}>
          <Icon name="refresh" />
          Relancer la recherche
        </button>
      </div>
    </div>
  );
}

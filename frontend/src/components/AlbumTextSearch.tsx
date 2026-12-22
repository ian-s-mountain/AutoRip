import { useEffect, useState } from "react";
import { api, type Provider, type ProviderSearchResult } from "../api/client";
import { Icon, Spinner } from "./Icon";

interface Props {
  onPick: (r: ProviderSearchResult) => void;
}

export function AlbumTextSearch({ onPick }: Props) {
  const [providers, setProviders] = useState<Provider[]>([]);
  const [providerId, setProviderId] = useState("");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ProviderSearchResult[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    api.listProviders("audio").then((ps) => {
      setProviders(ps);
      setProviderId(ps.find((p) => p.isDefault)?.id ?? ps[0]?.id ?? "");
    });
  }, []);

  async function search() {
    if (!query.trim() || !providerId) return;
    setSearching(true);
    try {
      const { results } = await api.searchMetadata(providerId, query);
      setResults(results);
    } catch {
      setResults([]);
    } finally {
      setSearching(false);
    }
  }

  function pick(r: ProviderSearchResult) {
    setResults([]);
    onPick(r);
  }

  return (
    <div className="field">
      <label className="field-label" htmlFor="album-text-search">
        Rechercher par nom
      </label>
      <div className="input-group">
        <select
          value={providerId}
          onChange={(e) => setProviderId(e.target.value)}
          aria-label="Fournisseur de métadonnées"
        >
          {providers
            .filter((p) => p.enabled)
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
        </select>
        <input
          id="album-text-search"
          type="text"
          placeholder="Artiste, album…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && search()}
        />
        <button type="button" className="btn btn-secondary" onClick={search} disabled={searching}>
          {searching ? <Spinner /> : <Icon name="search" />}
          Rechercher
        </button>
      </div>
      {results.length > 0 && (
        <ul className="search-results">
          {results.map((r) => (
            <li key={r.id}>
              <button type="button" className="result-button" onClick={() => pick(r)}>
                {r.poster ? <img className="result-poster is-square" src={r.poster} alt="" /> : null}
                <span className="result-text">
                  <span className="result-title">{r.title}</span>
                  <span className="result-sub">
                    {r.subtitle ?? ""}
                    {r.subtitle && r.year ? " · " : ""}
                    {r.year ?? ""}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

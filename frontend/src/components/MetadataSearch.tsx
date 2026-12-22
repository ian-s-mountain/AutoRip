import { useEffect, useState } from "react";
import { api, type Provider, type ProviderSearchResult } from "../api/client";
import { Icon, Spinner } from "./Icon";

interface Props {
  type: "film" | "serie";
  name: string;
  year?: number;
  onChange: (name: string, year?: number) => void;
}

export function MetadataSearch({ type, name, year, onChange }: Props) {
  const [providers, setProviders] = useState<Provider[]>([]);
  const [providerId, setProviderId] = useState("");
  const [results, setResults] = useState<ProviderSearchResult[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    api.listProviders("video").then((ps) => {
      setProviders(ps);
      setProviderId(ps.find((p) => p.isDefault)?.id ?? ps[0]?.id ?? "");
    });
  }, []);

  async function search() {
    if (!name.trim() || !providerId) return;
    setSearching(true);
    try {
      const { results } = await api.searchMetadata(providerId, name, type);
      setResults(results);
    } catch {
      setResults([]);
    } finally {
      setSearching(false);
    }
  }

  function pick(r: ProviderSearchResult) {
    setResults([]);
    onChange(r.title, Number(r.year) || undefined);
  }

  return (
    <div className="field">
      <label className="field-label" htmlFor="video-title-search">
        {type === "film" ? "Titre du film" : "Titre de la série"}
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
          id="video-title-search"
          type="text"
          placeholder={type === "film" ? "Ex. : Mariage de Claire et Paul" : "Ex. : Vacances en famille"}
          value={name}
          onChange={(e) => onChange(e.target.value, undefined)}
          onKeyDown={(e) => e.key === "Enter" && search()}
        />
        <button type="button" className="btn btn-secondary" onClick={search} disabled={searching}>
          {searching ? <Spinner /> : <Icon name="search" />}
          Rechercher
        </button>
      </div>
      {year && (
        <span className="chosen">
          <Icon name="check" />
          Titre et année confirmés ({year})
        </span>
      )}
      {results.length > 0 && (
        <ul className="search-results">
          {results.map((r) => (
            <li key={r.id}>
              <button type="button" className="result-button" onClick={() => pick(r)}>
                {r.poster ? (
                  <img className="result-poster" src={r.poster} alt="" />
                ) : (
                  <span className="result-poster" aria-hidden="true" />
                )}
                <span className="result-text">
                  <span className="result-title">{r.title}</span>
                  <span className="result-sub">{r.year ?? "Année inconnue"}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="field-hint">
        Recherche puis choisis un résultat pour fixer le titre et l'année, ou garde le texte tel quel. Le nom sert à ranger le
        fichier dans Jellyfin.
      </p>
    </div>
  );
}

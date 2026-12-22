import { useState } from "react";
import { api, type CustomProviderInput } from "../api/client";
import { Icon } from "../components/Icon";
import { ProviderList } from "../components/ProviderList";

function AddProviderForm({ mediaType, onAdded }: { mediaType: "video" | "audio"; onAdded: () => void }) {
  const [name, setName] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [queryParam, setQueryParam] = useState("");
  const [extraParams, setExtraParams] = useState("");
  const [extraHeaders, setExtraHeaders] = useState("");
  const [resultsPath, setResultsPath] = useState("");
  const [titlePath, setTitlePath] = useState("");
  const [subtitlePath, setSubtitlePath] = useState("");
  const [yearPath, setYearPath] = useState("");
  const [idPath, setIdPath] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  function validateJson(value: string, label: string): boolean {
    if (!value.trim()) return true;
    try {
      JSON.parse(value);
      return true;
    } catch {
      setError(`Le champ ${label} doit être du JSON valide`);
      return false;
    }
  }

  async function submit() {
    setError(null);
    if (!name.trim() || !baseUrl.trim() || !queryParam.trim() || !resultsPath.trim() || !titlePath.trim()) {
      setError("Nom, URL de base, paramètre de recherche, chemin des résultats et chemin du titre sont obligatoires");
      return;
    }
    if (!validateJson(extraParams, "Paramètres supplémentaires") || !validateJson(extraHeaders, "En-têtes supplémentaires")) {
      return;
    }
    const input: CustomProviderInput = {
      mediaType,
      name,
      apiKey: apiKey || undefined,
      baseUrl,
      queryParam,
      extraParams: extraParams || undefined,
      extraHeaders: extraHeaders || undefined,
      resultsPath,
      titlePath,
      subtitlePath: subtitlePath || undefined,
      yearPath: yearPath || undefined,
      idPath: idPath || undefined,
    };
    try {
      await api.createProvider(input);
      setName("");
      setApiKey("");
      setBaseUrl("");
      setQueryParam("");
      setExtraParams("");
      setExtraHeaders("");
      setResultsPath("");
      setTitlePath("");
      setSubtitlePath("");
      setYearPath("");
      setIdPath("");
      setOpen(false);
      onAdded();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  if (!open) {
    return (
      <div>
        <button type="button" className="btn btn-secondary" onClick={() => setOpen(true)}>
          <Icon name="plus" />
          Ajouter un fournisseur personnalisé
        </button>
      </div>
    );
  }

  return (
    <div className="form-grid add-provider">
      <h3 className="form-section-title">Nouveau fournisseur personnalisé</h3>
      <div className="form-columns">
        <label className="field">
          <span className="field-label">Nom</span>
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="field">
          <span className="field-label">Clé API (facultatif)</span>
          <input type="text" autoComplete="off" spellCheck={false} value={apiKey} onChange={(e) => setApiKey(e.target.value)} />
        </label>
        <label className="field">
          <span className="field-label">URL de base</span>
          <input type="text" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="https://…" />
        </label>
        <label className="field">
          <span className="field-label">Paramètre de recherche</span>
          <input type="text" value={queryParam} onChange={(e) => setQueryParam(e.target.value)} placeholder="q, query, term…" />
        </label>
      </div>

      <h3 className="form-section-title">Lecture de la réponse JSON</h3>
      <div className="form-columns">
        <label className="field">
          <span className="field-label">Chemin de la liste des résultats</span>
          <input type="text" value={resultsPath} onChange={(e) => setResultsPath(e.target.value)} placeholder="results" />
        </label>
        <label className="field">
          <span className="field-label">Chemin du titre</span>
          <input type="text" value={titlePath} onChange={(e) => setTitlePath(e.target.value)} placeholder="title" />
        </label>
        <label className="field">
          <span className="field-label">Chemin du sous-titre ou de l'artiste (facultatif)</span>
          <input type="text" value={subtitlePath} onChange={(e) => setSubtitlePath(e.target.value)} />
        </label>
        <label className="field">
          <span className="field-label">Chemin de l'année (facultatif)</span>
          <input type="text" value={yearPath} onChange={(e) => setYearPath(e.target.value)} />
        </label>
        <label className="field">
          <span className="field-label">Chemin de l'identifiant (facultatif)</span>
          <input type="text" value={idPath} onChange={(e) => setIdPath(e.target.value)} />
        </label>
      </div>

      <details className="disclosure">
        <summary>Options avancées</summary>
        <div className="form-columns" style={{ marginTop: 12 }}>
          <label className="field">
            <span className="field-label">Paramètres supplémentaires (JSON)</span>
            <textarea value={extraParams} onChange={(e) => setExtraParams(e.target.value)} placeholder='{"apikey":"{apiKey}"}' />
          </label>
          <label className="field">
            <span className="field-label">En-têtes supplémentaires (JSON)</span>
            <textarea
              value={extraHeaders}
              onChange={(e) => setExtraHeaders(e.target.value)}
              placeholder='{"Authorization":"Bearer {apiKey}"}'
            />
          </label>
        </div>
      </details>

      {error && (
        <div className="callout callout--danger" role="alert">
          <Icon name="alert" />
          <div className="callout-body">{error}</div>
        </div>
      )}

      <div className="form-actions">
        <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>
          Annuler
        </button>
        <button type="button" className="btn btn-primary" onClick={submit}>
          <Icon name="plus" />
          Ajouter
        </button>
      </div>
    </div>
  );
}

export function ProvidersPage() {
  const [refreshKey, setRefreshKey] = useState(0);
  const bump = () => setRefreshKey((k) => k + 1);

  return (
    <div className="page">
      <header className="page-header">
        <h1>Métadonnées</h1>
        <p>Les services qui retrouvent le titre exact et l'année d'un film, ou l'album d'un CD.</p>
      </header>

      <section className="card form-grid" aria-labelledby="providers-video">
        <div>
          <h2 className="card-title" id="providers-video">
            <Icon name="film" /> Films et séries
          </h2>
          <p className="card-subtitle">Le fournisseur par défaut est présélectionné dans la recherche du formulaire DVD.</p>
        </div>
        <ProviderList key={`video-${refreshKey}`} mediaType="video" />
        <AddProviderForm mediaType="video" onAdded={bump} />
      </section>

      <section className="card form-grid" aria-labelledby="providers-audio">
        <div>
          <h2 className="card-title" id="providers-audio">
            <Icon name="music" /> Musique
          </h2>
          <p className="card-subtitle">La reconnaissance automatique des CD passe par MusicBrainz ; ces fournisseurs servent à la recherche par nom.</p>
        </div>
        <ProviderList key={`audio-${refreshKey}`} mediaType="audio" />
        <AddProviderForm mediaType="audio" onAdded={bump} />
      </section>
    </div>
  );
}

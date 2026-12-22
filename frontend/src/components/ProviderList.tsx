import { useEffect, useState } from "react";
import { api, type Provider } from "../api/client";
import { Icon } from "./Icon";

interface Props {
  mediaType: "video" | "audio";
}

const KEY_NEEDED_KINDS = new Set(["omdb", "tmdb", "discogs"]);

const KIND_LABEL: Record<string, string> = {
  omdb: "OMDb",
  tmdb: "TMDB",
  musicbrainz: "MusicBrainz",
  discogs: "Discogs",
  custom: "Personnalisé",
};

export function ProviderList({ mediaType }: Props) {
  const [providers, setProviders] = useState<Provider[]>([]);
  const [keyDrafts, setKeyDrafts] = useState<Record<string, string>>({});

  function refresh() {
    api.listProviders(mediaType).then(setProviders);
  }

  useEffect(refresh, [mediaType]);

  async function toggleEnabled(p: Provider) {
    await api.updateProvider(p.id, { enabled: !p.enabled });
    refresh();
  }

  async function makeDefault(p: Provider) {
    await api.updateProvider(p.id, { isDefault: true });
    refresh();
  }

  async function saveKey(p: Provider) {
    await api.updateProvider(p.id, { apiKey: keyDrafts[p.id] ?? "" });
    refresh();
  }

  async function remove(p: Provider) {
    await api.deleteProvider(p.id);
    refresh();
  }

  if (providers.length === 0) {
    return null;
  }

  return (
    <div className="provider-list">
      {providers.map((p) => {
        const needsKey = KEY_NEEDED_KINDS.has(p.kind);
        const missingKey = needsKey && !p.apiKey;
        return (
          <div key={p.id} className={`provider-row${p.enabled ? "" : " is-disabled"}`}>
            <div className="provider-main">
              <span className="provider-name">{p.name}</span>
              <span className="badge">{KIND_LABEL[p.kind] ?? p.kind}</span>
              {p.isDefault && (
                <span className="badge badge--accent">
                  <Icon name="star" /> Par défaut
                </span>
              )}
              {missingKey && p.enabled && <span className="badge badge--warning">Clé API manquante</span>}

              <div className="provider-controls">
                {!p.isDefault && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => makeDefault(p)}>
                    Définir par défaut
                  </button>
                )}
                {!p.builtin && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => remove(p)}
                    aria-label={`Supprimer ${p.name}`}
                    title="Supprimer"
                  >
                    <Icon name="trash" />
                  </button>
                )}
                <label className="switch">
                  <input type="checkbox" role="switch" checked={p.enabled} onChange={() => toggleEnabled(p)} />
                  <span className="switch-track" aria-hidden="true" />
                  {p.enabled ? "Activé" : "Désactivé"}
                </label>
              </div>
            </div>

            {needsKey && (
              <div className="provider-key">
                <input
                  type="text"
                  placeholder="Clé API"
                  aria-label={`Clé API ${p.name}`}
                  autoComplete="off"
                  spellCheck={false}
                  value={keyDrafts[p.id] ?? p.apiKey ?? ""}
                  onChange={(e) => setKeyDrafts((d) => ({ ...d, [p.id]: e.target.value }))}
                />
                <button type="button" className="btn btn-secondary" onClick={() => saveKey(p)}>
                  <Icon name="key" />
                  Enregistrer
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

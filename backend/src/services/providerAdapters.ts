import type { MetadataProvider } from "@prisma/client";
import { USER_AGENT } from "./userAgent.js";

export interface ProviderSearchResult {
  id: string;
  title: string;
  subtitle: string | null;
  year: string | null;
  poster: string | null;
}

export interface SearchOpts {
  mediaSubtype?: "film" | "serie"; // only consulted by the tmdb adapter
}

export async function searchProvider(
  provider: MetadataProvider,
  query: string,
  opts: SearchOpts = {}
): Promise<ProviderSearchResult[]> {
  switch (provider.kind) {
    case "omdb":
      return searchOmdb(provider, query);
    case "tmdb":
      return searchTmdb(provider, query, opts);
    case "musicbrainz":
      return searchMusicBrainzText(query);
    case "discogs":
      return searchDiscogs(provider, query);
    case "custom":
      return searchCustom(provider, query);
    default:
      throw new Error(`Fournisseur inconnu : ${provider.kind}`);
  }
}

function requireApiKey(provider: MetadataProvider): string {
  if (!provider.apiKey) {
    throw new ApiKeyMissingError();
  }
  return provider.apiKey;
}

export class ApiKeyMissingError extends Error {
  constructor() {
    super("Clé API non configurée pour ce fournisseur");
  }
}

async function searchOmdb(provider: MetadataProvider, query: string): Promise<ProviderSearchResult[]> {
  const apiKey = requireApiKey(provider);
  const url = `https://www.omdbapi.com/?apikey=${encodeURIComponent(apiKey)}&s=${encodeURIComponent(query)}`;
  const response = await fetch(url);
  const data = (await response.json()) as any;
  if (data.Response === "False") return [];
  return (data.Search ?? []).map((r: any) => ({
    id: r.imdbID,
    title: r.Title,
    subtitle: null,
    year: r.Year ?? null,
    poster: r.Poster !== "N/A" ? r.Poster : null,
  }));
}

async function searchTmdb(
  provider: MetadataProvider,
  query: string,
  opts: SearchOpts
): Promise<ProviderSearchResult[]> {
  const apiKey = requireApiKey(provider);
  const endpoint = opts.mediaSubtype === "serie" ? "tv" : "movie";
  const url = `https://api.themoviedb.org/3/search/${endpoint}?query=${encodeURIComponent(query)}&language=${TMDB_LANGUAGE}&api_key=${encodeURIComponent(apiKey)}`;
  const response = await fetch(url);
  const data = (await response.json()) as any;
  return (data.results ?? []).map((r: any) => ({
    id: String(r.id),
    title: endpoint === "tv" ? r.name : r.title,
    // Titre original quand il diffère du titre français.
    subtitle: (() => {
      const original = endpoint === "tv" ? r.original_name : r.original_title;
      const title = endpoint === "tv" ? r.name : r.title;
      return original && original !== title ? original : null;
    })(),
    year: (endpoint === "tv" ? r.first_air_date : r.release_date)?.slice(0, 4) || null,
    poster: r.poster_path ? `https://image.tmdb.org/t/p/w92${r.poster_path}` : null,
  }));
}

async function searchMusicBrainzText(query: string): Promise<ProviderSearchResult[]> {
  const url = `https://musicbrainz.org/ws/2/release/?query=${encodeURIComponent(query)}&fmt=json&limit=10`;
  const response = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
  const data = (await response.json()) as any;
  return (data.releases ?? []).map((r: any) => ({
    id: r.id,
    title: r.title,
    subtitle: (r["artist-credit"] ?? []).map((ac: any) => ac.name).join(", ") || null,
    year: r.date ? String(r.date).slice(0, 4) : null,
    poster: null,
  }));
}

function splitArtistTitle(combined: string): [string | null, string] {
  const i = combined.indexOf(" - ");
  return i === -1 ? [null, combined] : [combined.slice(0, i), combined.slice(i + 3)];
}

async function searchDiscogs(provider: MetadataProvider, query: string): Promise<ProviderSearchResult[]> {
  const apiKey = requireApiKey(provider);
  const url = `https://api.discogs.com/database/search?q=${encodeURIComponent(query)}&type=release&token=${encodeURIComponent(apiKey)}`;
  const response = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
  const data = (await response.json()) as any;
  return (data.results ?? []).map((r: any) => {
    const [artist, album] = splitArtistTitle(r.title ?? "");
    return {
      id: String(r.id),
      title: album,
      subtitle: artist,
      year: r.year ? String(r.year) : null,
      poster: r.thumb || null,
    };
  });
}

/**
 * Minimal safe "get value at dot-path" — deliberately supports only plain
 * `a.b.c` object-key traversal, no bracket/array-index syntax and no
 * expression evaluation. Custom-provider configs are pasted by the user
 * into the Settings UI and later replayed as live fetch/parse logic, so
 * this must not become an eval-equivalent code-execution surface.
 */
export function getAtPath(obj: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>(
    (acc, key) => (acc != null && typeof acc === "object" ? (acc as Record<string, unknown>)[key] : undefined),
    obj
  );
}

async function searchCustom(provider: MetadataProvider, query: string): Promise<ProviderSearchResult[]> {
  const extraParams: Record<string, string> = provider.extraParams ? JSON.parse(provider.extraParams) : {};
  const extraHeaders: Record<string, string> = provider.extraHeaders ? JSON.parse(provider.extraHeaders) : {};
  const substitute = (v: string) => v.replace("{apiKey}", provider.apiKey ?? "");

  const url = new URL(provider.baseUrl!);
  url.searchParams.set(provider.queryParam!, query);
  for (const [k, v] of Object.entries(extraParams)) url.searchParams.set(k, substitute(v));

  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(extraHeaders)) headers[k] = substitute(v);

  const response = await fetch(url, { headers });
  const data = await response.json();
  const items = getAtPath(data, provider.resultsPath!);
  if (!Array.isArray(items)) return [];

  return items.map((item, i) => ({
    id: String(getAtPath(item, provider.idPath ?? "") ?? i),
    title: String(getAtPath(item, provider.titlePath!) ?? ""),
    subtitle: provider.subtitlePath ? String(getAtPath(item, provider.subtitlePath) ?? "") || null : null,
    year: provider.yearPath ? String(getAtPath(item, provider.yearPath) ?? "") || null : null,
    poster: null,
  }));
}

// ---------------------------------------------------------------------------
// Titres d'épisodes (TMDb), en français.
// ---------------------------------------------------------------------------

const TMDB_LANGUAGE = "fr-FR";

export interface TmdbShow {
  id: number;
  name: string;
  originalName: string | null;
  year: string | null;
}

export interface TmdbEpisode {
  episode: number;
  title: string;
  /** true quand TMDb n'a pas de titre français et que le titre anglais a été repris. */
  fallbackEnglish: boolean;
}

async function tmdbGet(apiKey: string, pathAndQuery: string): Promise<any> {
  const sep = pathAndQuery.includes("?") ? "&" : "?";
  const response = await fetch(
    `https://api.themoviedb.org/3${pathAndQuery}${sep}api_key=${encodeURIComponent(apiKey)}`
  );
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`TMDb a répondu ${response.status}`);
  return response.json();
}

export async function tmdbSearchShows(provider: MetadataProvider, query: string): Promise<TmdbShow[]> {
  const apiKey = requireApiKey(provider);
  const data = await tmdbGet(apiKey, `/search/tv?query=${encodeURIComponent(query)}&language=${TMDB_LANGUAGE}`);
  return (data?.results ?? []).slice(0, 10).map((r: any) => ({
    id: r.id,
    name: r.name,
    originalName: r.original_name && r.original_name !== r.name ? r.original_name : null,
    year: r.first_air_date?.slice(0, 4) || null,
  }));
}

// TMDb remplit les titres non traduits par « Épisode 12 » : ce n'est pas un vrai titre.
const PLACEHOLDER_TITLE = /^(épisode|episode)\s*\d+$/i;

export async function tmdbSeasonEpisodes(
  provider: MetadataProvider,
  showId: number,
  season: number
): Promise<TmdbEpisode[] | null> {
  const apiKey = requireApiKey(provider);
  const fr = await tmdbGet(apiKey, `/tv/${showId}/season/${season}?language=${TMDB_LANGUAGE}`);
  if (!fr) return null;
  const missing = (fr.episodes ?? []).some((e: any) => !e.name || PLACEHOLDER_TITLE.test(e.name.trim()));
  const en = missing ? await tmdbGet(apiKey, `/tv/${showId}/season/${season}?language=en-US`) : null;
  const enByNumber = new Map<number, string>(
    (en?.episodes ?? []).map((e: any) => [e.episode_number, (e.name ?? "").trim()])
  );
  return (fr.episodes ?? []).map((e: any) => {
    const frName = (e.name ?? "").trim();
    if (frName && !PLACEHOLDER_TITLE.test(frName)) {
      return { episode: e.episode_number, title: frName, fallbackEnglish: false };
    }
    const enName = enByNumber.get(e.episode_number) ?? "";
    const usable = enName && !PLACEHOLDER_TITLE.test(enName);
    return { episode: e.episode_number, title: usable ? enName : "", fallbackEnglish: !!usable };
  });
}

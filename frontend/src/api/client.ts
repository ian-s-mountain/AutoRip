export interface TrackInfo {
  id: number;
  language: string;
  languageCode: string;
  codec: string;
}

export interface TitleInfo {
  index: number;
  durationSeconds: number;
  audioTracks: TrackInfo[];
  subtitleTracks: TrackInfo[];
}

export interface ScanResult {
  titles: TitleInfo[];
  mainFeatureIndex: number;
}

export interface ProviderSearchResult {
  id: string;
  title: string;
  subtitle: string | null;
  year: string | null;
  poster: string | null;
}

export type ProviderKind = "omdb" | "tmdb" | "musicbrainz" | "discogs" | "custom";

export interface Provider {
  id: string;
  mediaType: "video" | "audio";
  kind: ProviderKind;
  name: string;
  builtin: boolean;
  enabled: boolean;
  isDefault: boolean;
  apiKey: string | null;
  baseUrl: string | null;
  queryParam: string | null;
  extraParams: string | null;
  extraHeaders: string | null;
  resultsPath: string | null;
  titlePath: string | null;
  subtitlePath: string | null;
  yearPath: string | null;
  idPath: string | null;
}

export interface CustomProviderInput {
  mediaType: "video" | "audio";
  name: string;
  apiKey?: string;
  baseUrl: string;
  queryParam: string;
  extraParams?: string;
  extraHeaders?: string;
  resultsPath: string;
  titlePath: string;
  subtitlePath?: string;
  yearPath?: string;
  idPath?: string;
}

export type DiscKind = "dvd" | "audio-cd" | "unknown";
export type MediaType = "film" | "serie" | "cd";
export type Encoder = "qsv_h264" | "x264" | "x265";
export type JobStatus = "queued" | "ripping" | "done" | "failed";

export interface TmdbShow {
  id: number;
  name: string;
  originalName: string | null;
  year: string | null;
}

export interface TmdbEpisode {
  episode: number;
  title: string;
  fallbackEnglish: boolean;
}

export interface Job {
  id: string;
  batchId: string;
  batchIndex: number;
  batchTotal: number;
  type: MediaType;
  name: string;
  year: number | null;
  season: number | null;
  episode: number | null;
  episodeTitle?: string | null;
  titleIndex: number | null;
  encoder: string;
  quality: number;
  status: JobStatus;
  progress: number;
  outputPath: string | null;
  sizeBytes: number | null;
  error: string | null;
  createdAt: string;
  finishedAt: string | null;
  discid: string | null;
  trackNumber: number | null;
  trackTitle: string | null;
  albumArtist: string | null;
}

export interface FilmSerieRipItemParams {
  type: "film" | "serie";
  titleIndex: number;
  name: string;
  year?: number;
  season?: number;
  episode?: number;
  audioTrackIds: number[];
  subtitleTrackIds: number[];
  encoder: Encoder;
  quality: number;
}

export interface CdRipItemParams {
  type: "cd";
  discid: string;
  albumArtist: string;
  name: string; // album title
  year?: number;
  trackNumber: number;
  trackTitle: string;
}

export type RipItemParams = FilmSerieRipItemParams | CdRipItemParams;

export interface CdTrack {
  number: number;
  startSector: number;
  lengthSector: number;
  durationSeconds: number;
}

export interface CdScanResult {
  tracks: CdTrack[];
  discId: string;
}

export interface MusicBrainzTrack {
  number: number;
  title: string;
}

export interface MusicBrainzRelease {
  releaseId: string;
  title: string;
  artist: string;
  year: number | null;
  tracks: MusicBrainzTrack[];
}

export interface RunningBatch {
  batchId: string;
  jobIds: string[];
  currentIndex: number;
}

/** What the single drive is doing right now (server-side lock). */
export type DriveActivity = "idle" | "scanning" | "ripping";

export type ScanKind = "dvd" | "cd";
export type ScanStatus = "idle" | "scanning" | "done" | "failed";
export type ScanErrorCode = "timeout" | "damaged" | "no-titles" | "cancelled" | "tool" | "no-disc" | "protected" | "unverified";

/** Background disc analysis, as reported by GET /api/disc/scan (result included) or /disc/status (without). */
export interface ScanState<R = ScanResult | CdScanResult> {
  status: ScanStatus;
  kind: ScanKind | null;
  startedAt: string | null;
  finishedAt: string | null;
  elapsedSeconds: number | null;
  timeoutSeconds: number | null;
  readErrors: number;
  stopping: boolean;
  error: string | null;
  errorCode: ScanErrorCode | null;
  errorDetail: string | null;
  result?: R | null;
}

/** GET /api/disc/status — polled by the page; never reads the disc itself. */
export interface DriveStatus {
  present: boolean;
  kind: DiscKind | null;
  activity: DriveActivity;
  batch: RunningBatch | null;
  scan: ScanState;
}

/** Error from the API, with the HTTP status and the backend's machine-readable code when present. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string | null
  ) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    headers: { "Content-Type": "application/json" },
    ...init,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    // 502/504 come from nginx when the backend is down or restarting.
    const fallback =
      res.status === 502 || res.status === 503 || res.status === 504
        ? "Le serveur AutoRip ne répond pas (redémarrage en cours ?). Nouvelle tentative automatique…"
        : `Erreur ${res.status}`;
    throw new ApiError(data.error ?? fallback, res.status, data.code ?? null);
  }
  return data as T;
}

export const api = {
  discStatus: () => request<DriveStatus>("/disc/status"),
  getScan: <R = ScanResult | CdScanResult>() => request<ScanState<R>>("/disc/scan"),
  /** Starts (or joins) the background analysis; `force` re-reads a disc already analysed. */
  scanDisc: (force = false) =>
    request<ScanState<ScanResult>>("/disc/scan", { method: "POST", body: JSON.stringify({ force }) }),
  scanCd: (force = false) =>
    request<ScanState<CdScanResult>>("/disc/scan-cd", { method: "POST", body: JSON.stringify({ force }) }),
  cancelScan: () => request<{ cancelled: boolean }>("/disc/scan/cancel", { method: "POST" }),
  searchMetadata: (providerId: string, q: string, mediaSubtype?: "film" | "serie") =>
    request<{ results: ProviderSearchResult[] }>(
      `/metadata/search?providerId=${encodeURIComponent(providerId)}&q=${encodeURIComponent(q)}${mediaSubtype ? `&mediaSubtype=${mediaSubtype}` : ""}`
    ),
  searchMusicBrainz: (discId: string) =>
    request<{ results: MusicBrainzRelease[] }>(`/metadata/musicbrainz?discid=${encodeURIComponent(discId)}`),
  listProviders: (mediaType: "video" | "audio") => request<Provider[]>(`/metadata/providers?mediaType=${mediaType}`),
  createProvider: (input: CustomProviderInput) =>
    request<Provider>("/metadata/providers", { method: "POST", body: JSON.stringify(input) }),
  updateProvider: (id: string, patch: Partial<Provider>) =>
    request<Provider>(`/metadata/providers/${id}`, { method: "PATCH", body: JSON.stringify(patch) }),
  deleteProvider: (id: string) => request<{ deleted: boolean }>(`/metadata/providers/${id}`, { method: "DELETE" }),
  startBatch: (items: RipItemParams[]) =>
    request<{ batchId: string; jobIds: string[] }>("/rip/batch", {
      method: "POST",
      body: JSON.stringify({ items }),
    }),
  cancelRip: () => request<{ cancelled: boolean }>("/rip/cancel", { method: "POST" }),
  currentBatch: () => request<RunningBatch | null>("/rip/current"),
  listJobs: () => request<Job[]>("/jobs"),
  getJob: (id: string) => request<Job>(`/jobs/${id}`),
  updateEpisode: (
    id: string,
    patch: { name?: string; season?: number; episode?: number; episodeTitle?: string | null }
  ) => request<Job>(`/jobs/${id}`, { method: "PATCH", body: JSON.stringify(patch) }),
  tmdbShows: (q: string) =>
    request<{ shows: TmdbShow[] }>(`/metadata/tmdb/shows?q=${encodeURIComponent(q)}`).then((r) => r.shows),
  tmdbEpisodes: (showId: number, season: number) =>
    request<{ episodes: TmdbEpisode[] }>(`/metadata/tmdb/episodes?showId=${showId}&season=${season}`).then(
      (r) => r.episodes
    ),
  rangerEpisode: (id: string) => request<Job>(`/jobs/${id}/ranger`, { method: "POST" }),
  rangerSerie: (name: string) =>
    request<{ results: { id: string; ok: boolean; outputPath?: string | null; error?: string }[] }>(
      "/jobs/ranger-serie",
      { method: "POST", body: JSON.stringify({ name }) }
    ),
};

export interface ItemStartEvent {
  jobId: string;
  index: number;
  total: number;
  name: string;
  episode?: number | null;
}
export interface ProgressEvent {
  jobId: string;
  percent: number;
  etaSeconds: number | null;
}
export interface ItemDoneEvent {
  jobId: string;
  outputPath: string;
  sizeBytes: number;
}
export interface ItemErrorEvent {
  jobId: string;
  message: string;
}

export type BatchItemStatus = "queued" | "ripping" | "done" | "failed";

/** One item of a batch as sent in the SSE `snapshot` event. */
export interface BatchItemSnapshot {
  jobId: string;
  index: number;
  total: number;
  type: string;
  name: string;
  season: number | null;
  episode: number | null;
  trackNumber: number | null;
  trackTitle: string | null;
  status: BatchItemStatus;
  percent: number;
  etaSeconds: number | null;
  outputPath: string | null;
  sizeBytes: number | null;
  error: string | null;
}

/** Full state of a batch, sent first on every (re)connection and once more at the end. */
export interface BatchSnapshot {
  batchId: string;
  running: boolean;
  items: BatchItemSnapshot[];
}

/** "connecting": first attempt; "live": receiving; "reconnecting": link lost, retrying on its own. */
export type StreamConnection = "connecting" | "live" | "reconnecting";

export interface BatchStreamHandlers {
  onSnapshot?: (s: BatchSnapshot) => void;
  onItemStart?: (e: ItemStartEvent) => void;
  onProgress?: (e: ProgressEvent) => void;
  onItemDone?: (e: ItemDoneEvent) => void;
  onItemError?: (e: ItemErrorEvent) => void;
  onBatchDone?: () => void;
  onConnectionChange?: (c: StreamConnection) => void;
}

/** The server sends a `ping` every 20 s; silence longer than this means a dead link. */
const STREAM_STALE_MS = 50_000;

/**
 * Follows a batch over SSE and keeps following it whatever happens to the
 * connection: nginx timeout, backend restart, laptop sleep, network change.
 * The browser's own EventSource retry covers simple drops; on top of that
 * this reopens the stream when the browser gives up (HTTP error such as a
 * 502 during a backend restart), when no message — not even a ping — has
 * arrived for 50 s (a link killed by sleep often looks open), and as soon as
 * the page becomes visible again after a long pause. Each new connection
 * starts with a full snapshot, so nothing missed meanwhile is lost.
 *
 * Returns a function that closes the stream for good.
 */
export function openBatchStream(batchId: string, handlers: BatchStreamHandlers): () => void {
  const url = `/api/rip/${encodeURIComponent(batchId)}/events`;
  let source: EventSource | null = null;
  let stopped = false;
  let everConnected = false;
  let lastMessageAt = Date.now();
  let retryDelay = 2000;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;

  const setConnection = (c: StreamConnection) => handlers.onConnectionChange?.(c);

  function stop() {
    stopped = true;
    clearTimeout(retryTimer);
    clearInterval(watchdog);
    document.removeEventListener("visibilitychange", onWake);
    window.removeEventListener("online", onWake);
    source?.close();
    source = null;
  }

  function scheduleReconnect() {
    clearTimeout(retryTimer);
    retryTimer = setTimeout(connect, retryDelay);
    retryDelay = Math.min(retryDelay * 2, 30_000);
  }

  function connect() {
    if (stopped) return;
    clearTimeout(retryTimer);
    source?.close();
    setConnection(everConnected ? "reconnecting" : "connecting");
    lastMessageAt = Date.now();

    const s = new EventSource(url);
    source = s;
    const listen = <T,>(event: string, cb?: (data: T) => void) => {
      s.addEventListener(event, (e) => {
        if (s !== source) return; // superseded connection
        lastMessageAt = Date.now();
        if (!cb) return;
        let data: T;
        try {
          data = JSON.parse((e as MessageEvent).data) as T;
        } catch {
          return;
        }
        cb(data);
      });
    };

    s.onopen = () => {
      if (s !== source) return;
      everConnected = true;
      retryDelay = 2000;
      lastMessageAt = Date.now();
      setConnection("live");
    };
    s.onerror = () => {
      if (stopped || s !== source) return;
      setConnection("reconnecting");
      // CONNECTING: the browser retries by itself. CLOSED: it gave up.
      if (s.readyState === EventSource.CLOSED) scheduleReconnect();
    };

    listen("ping");
    listen("snapshot", handlers.onSnapshot);
    listen("item-start", handlers.onItemStart);
    listen("progress", handlers.onProgress);
    listen("item-done", handlers.onItemDone);
    listen("item-error", handlers.onItemError);
    listen("batch-done", () => {
      // Close before the server ends the response, or EventSource would reconnect.
      stop();
      handlers.onBatchDone?.();
    });
  }

  function onWake() {
    if (stopped || document.visibilityState !== "visible") return;
    if (Date.now() - lastMessageAt > 25_000) connect();
  }

  const watchdog = setInterval(() => {
    if (!stopped && Date.now() - lastMessageAt > STREAM_STALE_MS) connect();
  }, 10_000);
  document.addEventListener("visibilitychange", onWake);
  window.addEventListener("online", onWake);

  connect();
  return stop;
}

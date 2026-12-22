/**
 * DEMO MODE ONLY (development, `?demo=…`): a fake AutoRip backend running in
 * the page. It replaces window.fetch for /api/* and window.EventSource, so the
 * real application — hooks, API client and components untouched — can be
 * seen in every state without a drive or a server. Never loaded in a
 * production build (see main.tsx).
 */
import type {
  BatchItemSnapshot,
  CdScanResult,
  DiscKind,
  DriveActivity,
  Job,
  Provider,
  RipItemParams,
  ScanResult,
  ScanState,
} from "../api/client";

export type Scenario =
  | "vide"
  | "dvd"
  | "cd"
  | "inconnu"
  | "analyse"
  | "abime"
  | "echec"
  | "protege"
  | "rip"
  | "rip-serie"
  | "hors-ligne";

export const SCENARIOS: { id: Scenario; label: string }[] = [
  { id: "vide", label: "Lecteur vide" },
  { id: "dvd", label: "DVD analysé" },
  { id: "cd", label: "CD analysé" },
  { id: "inconnu", label: "Disque inconnu" },
  { id: "analyse", label: "Analyse en cours" },
  { id: "abime", label: "Disque abîmé" },
  { id: "echec", label: "Analyse en échec" },
  { id: "protege", label: "Disque protégé" },
  { id: "rip", label: "Rip d'un film" },
  { id: "rip-serie", label: "Rip d'une série" },
  { id: "hors-ligne", label: "Serveur injoignable" },
];

// ---------------------------------------------------------------------------
// Fake data
// ---------------------------------------------------------------------------

const DVD_RESULT: ScanResult = {
  mainFeatureIndex: 1,
  titles: [
    {
      index: 1,
      durationSeconds: 7_265,
      audioTracks: [
        { id: 1, language: "Français", languageCode: "fra", codec: "AC3 5.1" },
        { id: 2, language: "Anglais", languageCode: "eng", codec: "AC3 5.1" },
        { id: 3, language: "Français (audiodescription)", languageCode: "fra", codec: "AC3 2.0" },
      ],
      subtitleTracks: [
        { id: 1, language: "Français", languageCode: "fra", codec: "VOBSUB" },
        { id: 2, language: "Français (sourds et malentendants)", languageCode: "fra", codec: "VOBSUB" },
        { id: 3, language: "Anglais", languageCode: "eng", codec: "VOBSUB" },
      ],
    },
    ...[2, 3, 4, 5].map((index) => ({
      index,
      durationSeconds: 1_560 + index * 37,
      audioTracks: [{ id: 1, language: "Français", languageCode: "fra", codec: "AC3 2.0" }],
      subtitleTracks: [],
    })),
    {
      index: 6,
      durationSeconds: 95,
      audioTracks: [{ id: 1, language: "Français", languageCode: "fra", codec: "AC3 2.0" }],
      subtitleTracks: [],
    },
  ],
};

const CD_RESULT: CdScanResult = {
  discId: "demo-disc-id",
  tracks: [222, 251, 198, 305, 187, 264, 241, 333, 176, 289].map((d, i) => ({
    number: i + 1,
    startSector: 0,
    lengthSector: 0,
    durationSeconds: d,
  })),
};

const ALBUM_TITLES = [
  "La Javanaise",
  "Le Poinçonneur des Lilas",
  "Elisa",
  "Initials B.B.",
  "La Chanson de Prévert",
  "Comic Strip",
  "Requiem pour un con",
  "Je suis venu te dire que je m'en vais",
  "L'Eau à la bouche",
  "Couleur café",
];

function provider(p: Partial<Provider> & Pick<Provider, "id" | "mediaType" | "kind" | "name">): Provider {
  return {
    builtin: true,
    enabled: true,
    isDefault: false,
    apiKey: null,
    baseUrl: null,
    queryParam: null,
    extraParams: null,
    extraHeaders: null,
    resultsPath: null,
    titlePath: null,
    subtitlePath: null,
    yearPath: null,
    idPath: null,
    ...p,
  };
}

let providers: Provider[] = [
  provider({ id: "tmdb", mediaType: "video", kind: "tmdb", name: "The Movie Database", isDefault: true, apiKey: "demo-1234" }),
  provider({ id: "omdb", mediaType: "video", kind: "omdb", name: "OMDb", enabled: false }),
  provider({ id: "mb", mediaType: "audio", kind: "musicbrainz", name: "MusicBrainz", isDefault: true }),
  provider({ id: "discogs", mediaType: "audio", kind: "discogs", name: "Discogs" }),
  provider({
    id: "custom-1",
    mediaType: "audio",
    kind: "custom",
    name: "Bibliothèque perso",
    builtin: false,
    baseUrl: "https://exemple.local/api",
  }),
];

function makeJobs(): Job[] {
  const base = {
    batchId: "b",
    batchIndex: 0,
    batchTotal: 1,
    titleIndex: 1,
    encoder: "x264",
    quality: 60,
    progress: 100,
    outputPath: null,
    error: null,
    finishedAt: null,
    discid: null,
    trackNumber: null,
    trackTitle: null,
    albumArtist: null,
    season: null,
    episode: null,
    year: null,
  };
  const day = 86_400_000;
  const now = Date.now();
  const jobs: Job[] = [
    { ...base, id: "j1", type: "film", name: "Mariage de Claire et Paul", year: 2001, status: "done", sizeBytes: 2.31 * 1024 ** 3, createdAt: new Date(now - 0.2 * day).toISOString() },
    { ...base, id: "j2", type: "serie", name: "Vacances en famille", season: 1, episode: 3, status: "done", sizeBytes: 412 * 1024 ** 2, createdAt: new Date(now - 1.1 * day).toISOString() },
    { ...base, id: "j3", type: "serie", name: "Vacances en famille", season: 1, episode: 4, status: "failed", error: "Erreur de lecture au secteur 1 284 532", sizeBytes: null, createdAt: new Date(now - 1.1 * day).toISOString() },
    { ...base, id: "j4", type: "cd", name: "Initials SG", albumArtist: "Serge Gainsbourg", year: 1987, trackNumber: 1, trackTitle: "La Javanaise", status: "done", sizeBytes: 28 * 1024 ** 2, createdAt: new Date(now - 3 * day).toISOString() },
    { ...base, id: "j5", type: "film", name: "Noël en famille", year: 1994, status: "done", sizeBytes: 1.87 * 1024 ** 3, createdAt: new Date(now - 6 * day).toISOString() },
  ];
  return jobs;
}

// ---------------------------------------------------------------------------
// Server state
// ---------------------------------------------------------------------------

interface Batch {
  batchId: string;
  running: boolean;
  items: BatchItemSnapshot[];
  /** Percent gained per second by the current item. */
  speed: number;
}

interface ServerState {
  offline: boolean;
  present: boolean;
  kind: DiscKind | null;
  scan: ScanState<ScanResult | CdScanResult>;
  scanDurationMs: number;
  readErrorsPerSecond: number;
  scanWillFail: boolean;
  batch: Batch | null;
  jobs: Job[];
}

const idleScan = (): ScanState<ScanResult | CdScanResult> => ({
  status: "idle",
  kind: null,
  startedAt: null,
  finishedAt: null,
  elapsedSeconds: null,
  timeoutSeconds: null,
  readErrors: 0,
  stopping: false,
  error: null,
  errorCode: null,
  errorDetail: null,
  result: null,
});

const DAMAGED_DETAIL = `libdvdnav: Using dvdnav version 6.1.1
libdvdread: Error reading from sector 1284532: Input/output error
libdvdread: Error reading from sector 1284533: Input/output error
libdvdread: Error reading from sector 1284534: Input/output error
[13:42:07] scan: DVD has 0 title(s)
HandBrakeCLI exited with code 3`;

function doneScan(kind: "dvd" | "cd", ageSeconds = 600): ScanState<ScanResult | CdScanResult> {
  const end = Date.now() - ageSeconds * 1000;
  return {
    ...idleScan(),
    status: "done",
    kind,
    startedAt: new Date(end - 47_000).toISOString(),
    finishedAt: new Date(end).toISOString(),
    elapsedSeconds: 47,
    timeoutSeconds: 600,
    result: kind === "dvd" ? DVD_RESULT : CD_RESULT,
  };
}

function scanningScan(kind: "dvd" | "cd", elapsed: number): ScanState<ScanResult | CdScanResult> {
  return {
    ...idleScan(),
    status: "scanning",
    kind,
    startedAt: new Date(Date.now() - elapsed * 1000).toISOString(),
    timeoutSeconds: 600,
  };
}

function itemSnapshot(i: number, total: number, it: Partial<BatchItemSnapshot> & Pick<BatchItemSnapshot, "type" | "name">): BatchItemSnapshot {
  return {
    jobId: `demo-job-${i}`,
    index: i,
    total,
    season: null,
    episode: null,
    trackNumber: null,
    trackTitle: null,
    status: "queued",
    percent: 0,
    etaSeconds: null,
    outputPath: null,
    sizeBytes: null,
    error: null,
    ...it,
  };
}

function initialState(scenario: Scenario): ServerState {
  const s: ServerState = {
    offline: false,
    present: true,
    kind: "dvd",
    scan: idleScan(),
    scanDurationMs: 6000,
    readErrorsPerSecond: 0,
    scanWillFail: false,
    batch: null,
    jobs: makeJobs(),
  };
  switch (scenario) {
    case "vide":
      s.present = false;
      s.kind = null;
      break;
    case "dvd":
      s.scan = doneScan("dvd");
      break;
    case "cd":
      s.kind = "audio-cd";
      s.scan = doneScan("cd");
      break;
    case "inconnu":
      s.kind = "unknown";
      break;
    case "analyse":
      s.scan = scanningScan("dvd", 23);
      s.scanDurationMs = 3_600_000;
      break;
    case "abime":
      s.scan = { ...scanningScan("dvd", 154), readErrors: 37 };
      s.scanDurationMs = 3_600_000;
      s.readErrorsPerSecond = 0.6;
      break;
    case "echec":
      s.scan = {
        ...idleScan(),
        status: "failed",
        kind: "dvd",
        startedAt: new Date(Date.now() - 400_000).toISOString(),
        finishedAt: new Date(Date.now() - 120_000).toISOString(),
        elapsedSeconds: 280,
        timeoutSeconds: 600,
        readErrors: 214,
        error: "Le disque semble abîmé : trop d'erreurs de lecture. Nettoie-le puis réessaie.",
        errorCode: "damaged",
        errorDetail: DAMAGED_DETAIL,
      };
      s.scanWillFail = true;
      break;
    case "protege":
      s.scan = {
        ...idleScan(),
        status: "failed",
        kind: "dvd",
        startedAt: new Date(Date.now() - 3_000).toISOString(),
        finishedAt: new Date(Date.now() - 1_000).toISOString(),
        elapsedSeconds: 2,
        timeoutSeconds: 600,
        error: "Disque protégé : AutoRip ne copie que les disques sans protection.",
        errorCode: "protected",
        errorDetail: "Protection annoncée par le lecteur (type 1).",
      };
      break;
    case "rip":
      s.scan = doneScan("dvd", 3000);
      s.batch = {
        batchId: "demo-batch",
        running: true,
        speed: 0.015,
        items: [
          itemSnapshot(0, 1, {
            type: "film",
            name: "Mariage de Claire et Paul",
            status: "ripping",
            percent: 37,
            etaSeconds: 4200,
          }),
        ],
      };
      break;
    case "rip-serie":
      s.scan = doneScan("dvd", 3000);
      s.batch = {
        batchId: "demo-batch",
        running: true,
        speed: 1.5,
        items: [
          itemSnapshot(0, 5, {
            type: "serie",
            name: "Vacances en famille",
            season: 1,
            episode: 1,
            status: "done",
            percent: 100,
            outputPath: "/media/Series/Vacances en famille/Saison 01/Vacances en famille - S01E01 [DVDRip].mkv",
          }),
          itemSnapshot(1, 5, {
            type: "serie",
            name: "Vacances en famille",
            season: 1,
            episode: 2,
            status: "failed",
            error: "HandBrake s'est arrêté (code 3) : erreur de lecture au secteur 1 284 532.",
          }),
          itemSnapshot(2, 5, { type: "serie", name: "Vacances en famille", season: 1, episode: 3, status: "ripping", percent: 64, etaSeconds: 24 }),
          itemSnapshot(3, 5, { type: "serie", name: "Vacances en famille", season: 1, episode: 4 }),
          itemSnapshot(4, 5, { type: "serie", name: "Vacances en famille", season: 1, episode: 5 }),
        ],
      };
      break;
    case "hors-ligne":
      s.offline = true;
      break;
  }
  return s;
}

let state: ServerState = initialState("vide");

// ---------------------------------------------------------------------------
// Event stream (fake EventSource)
// ---------------------------------------------------------------------------

type Listener = (event: string, data: unknown) => void;
const listeners = new Set<Listener>();

function emit(event: string, data: unknown) {
  for (const l of [...listeners]) l(event, data);
}

function batchSnapshot() {
  const b = state.batch;
  return { batchId: b?.batchId ?? "", running: b?.running ?? false, items: b?.items ?? [] };
}

class FakeEventSource {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSED = 2;
  readyState = FakeEventSource.CONNECTING;
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  private handlers = new Map<string, Set<(e: MessageEvent) => void>>();
  private listener: Listener;
  private ping: ReturnType<typeof setInterval>;

  constructor(readonly url: string) {
    this.listener = (event, data) => this.dispatch(event, data);
    this.ping = setInterval(() => this.dispatch("ping", {}), 15_000);
    setTimeout(() => {
      if (this.readyState === FakeEventSource.CLOSED) return;
      this.readyState = FakeEventSource.OPEN;
      this.onopen?.();
      this.dispatch("snapshot", batchSnapshot());
      if (!state.batch?.running) this.dispatch("batch-done", {});
      else listeners.add(this.listener);
    }, 700);
  }

  addEventListener(event: string, cb: (e: MessageEvent) => void) {
    if (!this.handlers.has(event)) this.handlers.set(event, new Set());
    this.handlers.get(event)!.add(cb);
  }

  removeEventListener(event: string, cb: (e: MessageEvent) => void) {
    this.handlers.get(event)?.delete(cb);
  }

  close() {
    this.readyState = FakeEventSource.CLOSED;
    listeners.delete(this.listener);
    clearInterval(this.ping);
  }

  private dispatch(event: string, data: unknown) {
    if (this.readyState !== FakeEventSource.OPEN) return;
    const e = new MessageEvent(event, { data: JSON.stringify(data) });
    for (const cb of this.handlers.get(event) ?? []) cb(e);
  }
}

// ---------------------------------------------------------------------------
// Simulation clock
// ---------------------------------------------------------------------------

function tick() {
  // Analysis
  const scan = state.scan;
  if (scan.status === "scanning" && scan.startedAt) {
    const elapsedMs = Date.now() - new Date(scan.startedAt).getTime();
    scan.readErrors += Math.random() < state.readErrorsPerSecond ? 1 : 0;
    if (scan.stopping && elapsedMs > 0) {
      state.scan = {
        ...scan,
        status: "failed",
        finishedAt: new Date().toISOString(),
        elapsedSeconds: Math.round(elapsedMs / 1000),
        stopping: false,
        error: "Analyse arrêtée à ta demande.",
        errorCode: "cancelled",
      };
    } else if (elapsedMs >= state.scanDurationMs) {
      state.scan = state.scanWillFail
        ? {
            ...scan,
            status: "failed",
            finishedAt: new Date().toISOString(),
            elapsedSeconds: Math.round(elapsedMs / 1000),
            error: "Le disque semble abîmé : trop d'erreurs de lecture. Nettoie-le puis réessaie.",
            errorCode: "damaged",
            errorDetail: DAMAGED_DETAIL,
          }
        : { ...doneScan(scan.kind === "cd" ? "cd" : "dvd", 0), startedAt: scan.startedAt };
    }
  }

  // Rip
  const b = state.batch;
  if (!b?.running) return;
  const current = b.items.find((i) => i.status === "ripping");
  if (!current) return;
  current.percent = Math.min(100, current.percent + b.speed);
  current.etaSeconds = Math.round((100 - current.percent) / b.speed);
  emit("progress", { jobId: current.jobId, percent: Math.floor(current.percent), etaSeconds: current.etaSeconds });
  if (current.percent < 100) return;

  current.status = "done";
  current.etaSeconds = null;
  current.outputPath =
    current.type === "cd"
      ? `/media/Musique/${current.name}/${String(current.trackNumber).padStart(2, "0")} - ${current.trackTitle}.flac`
      : current.type === "serie"
        ? `/media/Series/${current.name}/Saison 01/${current.name} - S01E${String(current.episode).padStart(2, "0")} [DVDRip].mkv`
        : `/media/Films/${current.name} [DVDRip].mkv`;
  emit("item-done", { jobId: current.jobId, outputPath: current.outputPath, sizeBytes: 1 });
  const next = b.items.find((i) => i.status === "queued");
  if (next) {
    next.status = "ripping";
    emit("item-start", { jobId: next.jobId, index: next.index, total: next.total, name: next.name, episode: next.episode });
  } else {
    finishBatch();
  }
}

function finishBatch() {
  const b = state.batch;
  if (!b) return;
  b.running = false;
  state.present = false; // the real server ejects the disc
  state.kind = null;
  state.scan = idleScan();
  emit("snapshot", batchSnapshot());
  emit("batch-done", {});
}

// ---------------------------------------------------------------------------
// Fake HTTP API
// ---------------------------------------------------------------------------

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}

function activity(): DriveActivity {
  if (state.batch?.running) return "ripping";
  if (state.scan.status === "scanning") return "scanning";
  return "idle";
}

function publicScan(withResult: boolean): ScanState<ScanResult | CdScanResult> {
  const s = state.scan;
  const elapsedSeconds =
    s.status === "scanning" && s.startedAt ? Math.round((Date.now() - new Date(s.startedAt).getTime()) / 1000) : s.elapsedSeconds;
  const out = { ...s, elapsedSeconds };
  if (!withResult) delete out.result;
  return out;
}

function startScan(kind: "dvd" | "cd", force: boolean) {
  if (state.batch?.running) return json({ error: "Le lecteur est occupé par un rip.", code: "busy" }, 409);
  if (!state.present) return json({ error: "Aucun disque dans le lecteur.", code: "no-disc" }, 409);
  if (state.scan.status === "scanning") return json(publicScan(true));
  if (state.scan.status === "done" && state.scan.kind === kind && !force) return json(publicScan(true));
  state.scan = { ...scanningScan(kind, 0) };
  if (state.scanDurationMs > 60_000) state.scanDurationMs = 8000;
  return json(publicScan(true));
}

function startBatch(items: RipItemParams[]) {
  const total = items.length;
  state.scan = idleScan();
  state.batch = {
    batchId: `demo-batch-${Date.now()}`,
    running: true,
    speed: total > 1 ? 4 : 1.2,
    items: items.map((it, i) =>
      itemSnapshot(i, total, {
        type: it.type,
        name: it.name,
        status: i === 0 ? "ripping" : "queued",
        episode: it.type === "serie" ? (it.episode ?? null) : null,
        season: it.type === "serie" ? (it.season ?? null) : null,
        trackNumber: it.type === "cd" ? it.trackNumber : null,
        trackTitle: it.type === "cd" ? it.trackTitle : null,
      })
    ),
  };
  return json({ batchId: state.batch.batchId, jobIds: state.batch.items.map((i) => i.jobId) });
}

async function handle(url: URL, init?: RequestInit): Promise<Response> {
  const method = (init?.method ?? "GET").toUpperCase();
  const body = init?.body ? JSON.parse(String(init.body)) : {};
  const path = url.pathname.replace(/^\/api/, "");

  if (path === "/disc/status") {
    const b = state.batch;
    return json({
      present: state.present,
      kind: state.present ? state.kind : null,
      activity: activity(),
      batch:
        b?.running
          ? { batchId: b.batchId, jobIds: b.items.map((i) => i.jobId), currentIndex: b.items.findIndex((i) => i.status === "ripping") }
          : null,
      scan: publicScan(false),
    });
  }
  if (path === "/disc/scan" && method === "GET") return json(publicScan(true));
  if (path === "/disc/scan" && method === "POST") return startScan("dvd", !!body.force);
  if (path === "/disc/scan-cd" && method === "POST") return startScan("cd", !!body.force);
  if (path === "/disc/scan/cancel") {
    if (state.scan.status === "scanning") state.scan.stopping = true;
    return json({ cancelled: true });
  }

  if (path === "/metadata/providers" && method === "GET") {
    return json(providers.filter((p) => p.mediaType === url.searchParams.get("mediaType")));
  }
  if (path === "/metadata/providers" && method === "POST") {
    const p = provider({ ...body, id: `custom-${Date.now()}`, kind: "custom", builtin: false });
    providers = [...providers, p];
    return json(p);
  }
  const providerMatch = path.match(/^\/metadata\/providers\/(.+)$/);
  if (providerMatch) {
    const id = providerMatch[1];
    if (method === "DELETE") {
      providers = providers.filter((p) => p.id !== id);
      return json({ deleted: true });
    }
    const target = providers.find((p) => p.id === id);
    if (!target) return json({ error: "Fournisseur introuvable" }, 404);
    if (body.isDefault) providers = providers.map((p) => (p.mediaType === target.mediaType ? { ...p, isDefault: p.id === id } : p));
    providers = providers.map((p) => (p.id === id ? { ...p, ...body } : p));
    return json(providers.find((p) => p.id === id));
  }
  if (path === "/metadata/search") {
    const q = url.searchParams.get("q") ?? "";
    await new Promise((r) => setTimeout(r, 500));
    return json({
      results: [
        { id: "r1", title: q || "Mariage", subtitle: "Serge Gainsbourg", year: "2001", poster: null },
        { id: "r2", title: `${q || "Mariage"} (version longue)`, subtitle: null, year: "2004", poster: null },
        { id: "r3", title: `Le retour de ${q || "Mariage"}`, subtitle: null, year: "2011", poster: null },
      ],
    });
  }
  if (path === "/metadata/musicbrainz") {
    await new Promise((r) => setTimeout(r, 900));
    const tracks = ALBUM_TITLES.map((title, i) => ({ number: i + 1, title }));
    return json({
      results: [
        { releaseId: "mb1", title: "Initials SG", artist: "Serge Gainsbourg", year: 1987, tracks },
        { releaseId: "mb2", title: "Initials SG (réédition)", artist: "Serge Gainsbourg", year: 2001, tracks },
      ],
    });
  }

  if (path === "/rip/batch" && method === "POST") return startBatch(body.items as RipItemParams[]);
  if (path === "/rip/cancel") {
    const b = state.batch;
    if (b?.running) {
      setTimeout(() => {
        const current = b.items.find((i) => i.status === "ripping");
        if (current) {
          current.status = "failed";
          current.error = "Rip annulé à ta demande.";
          emit("item-error", { jobId: current.jobId, message: current.error });
        }
        finishBatch();
      }, 1500);
    }
    return json({ cancelled: true });
  }
  if (path === "/rip/current") {
    const b = state.batch;
    return json(b?.running ? { batchId: b.batchId, jobIds: b.items.map((i) => i.jobId), currentIndex: 0 } : null);
  }
  if (path === "/jobs") return json(state.jobs);

  return json({ error: `Route de démonstration inconnue : ${method} ${path}` }, 404);
}

/** Installs the fake server for a scenario. Call before the app mounts. */
export function installMockServer(scenario: Scenario) {
  state = initialState(scenario);
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, window.location.href);
    if (!url.pathname.startsWith("/api/")) return realFetch(input, init);
    await new Promise((r) => setTimeout(r, 120));
    if (state.offline) throw new TypeError("Failed to fetch");
    return handle(url, init);
  };
  (window as unknown as { EventSource: unknown }).EventSource = FakeEventSource;
  setInterval(tick, 1000);
}

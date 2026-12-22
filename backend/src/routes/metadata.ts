import { Router } from "express";
import { prisma } from "../db.js";
import {
  ApiKeyMissingError,
  searchProvider,
  tmdbSeasonEpisodes,
  tmdbSearchShows,
} from "../services/providerAdapters.js";
import { USER_AGENT } from "../services/userAgent.js";

export const metadataRouter = Router();

metadataRouter.get("/search", async (req, res) => {
  const providerId = req.query.providerId as string | undefined;
  const q = req.query.q as string | undefined;
  const mediaSubtype = req.query.mediaSubtype as "film" | "serie" | undefined;
  if (!providerId || !q) {
    res.status(400).json({ error: "Paramètre providerId ou q manquant" });
    return;
  }
  const provider = await prisma.metadataProvider.findUnique({ where: { id: providerId } });
  if (!provider) {
    res.status(404).json({ error: "Fournisseur introuvable" });
    return;
  }
  if (!provider.enabled) {
    res.status(400).json({ error: "Ce fournisseur est désactivé" });
    return;
  }
  try {
    const results = await searchProvider(provider, q, { mediaSubtype });
    res.json({ results });
  } catch (err) {
    if (err instanceof ApiKeyMissingError) {
      res.status(503).json({ error: err.message });
      return;
    }
    res.status(502).json({ error: (err as Error).message });
  }
});

metadataRouter.get("/providers", async (req, res) => {
  const mediaType = req.query.mediaType as string | undefined;
  if (mediaType !== "video" && mediaType !== "audio") {
    res.status(400).json({ error: "Paramètre mediaType invalide (video|audio attendu)" });
    return;
  }
  const providers = await prisma.metadataProvider.findMany({
    where: { mediaType },
    orderBy: { createdAt: "asc" },
  });
  res.json(providers);
});

function parseJsonField(value: unknown, fieldName: string): void {
  if (value === undefined || value === null || value === "") return;
  try {
    JSON.parse(value as string);
  } catch {
    throw new Error(`Le champ ${fieldName} doit être du JSON valide`);
  }
}

metadataRouter.post("/providers", async (req, res) => {
  const body = req.body as Record<string, unknown>;
  if (!body.mediaType || !body.name || !body.baseUrl || !body.queryParam || !body.resultsPath || !body.titlePath) {
    res.status(400).json({ error: "Champs obligatoires manquants (mediaType, name, baseUrl, queryParam, resultsPath, titlePath)" });
    return;
  }
  try {
    parseJsonField(body.extraParams, "extraParams");
    parseJsonField(body.extraHeaders, "extraHeaders");
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
    return;
  }
  const provider = await prisma.metadataProvider.create({
    data: {
      mediaType: body.mediaType as string,
      kind: "custom",
      name: body.name as string,
      builtin: false,
      apiKey: (body.apiKey as string) || null,
      baseUrl: body.baseUrl as string,
      queryParam: body.queryParam as string,
      extraParams: (body.extraParams as string) || null,
      extraHeaders: (body.extraHeaders as string) || null,
      resultsPath: body.resultsPath as string,
      titlePath: body.titlePath as string,
      subtitlePath: (body.subtitlePath as string) || null,
      yearPath: (body.yearPath as string) || null,
      idPath: (body.idPath as string) || null,
    },
  });
  res.status(201).json(provider);
});

metadataRouter.patch("/providers/:id", async (req, res) => {
  const { id } = req.params;
  const provider = await prisma.metadataProvider.findUnique({ where: { id } });
  if (!provider) {
    res.status(404).json({ error: "Fournisseur introuvable" });
    return;
  }
  const body = req.body as Record<string, unknown>;
  try {
    parseJsonField(body.extraParams, "extraParams");
    parseJsonField(body.extraHeaders, "extraHeaders");
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
    return;
  }

  if (body.isDefault === true) {
    await prisma.$transaction([
      prisma.metadataProvider.updateMany({
        where: { mediaType: provider.mediaType, isDefault: true },
        data: { isDefault: false },
      }),
      prisma.metadataProvider.update({ where: { id }, data: { isDefault: true } }),
    ]);
  }

  const { isDefault, ...rest } = body;
  const updated = await prisma.metadataProvider.update({
    where: { id },
    data: rest,
  });
  res.json(updated);
});

metadataRouter.delete("/providers/:id", async (req, res) => {
  const { id } = req.params;
  const provider = await prisma.metadataProvider.findUnique({ where: { id } });
  if (!provider) {
    res.status(404).json({ error: "Fournisseur introuvable" });
    return;
  }
  if (provider.builtin) {
    res.status(400).json({ error: "Impossible de supprimer un fournisseur intégré" });
    return;
  }
  await prisma.metadataProvider.delete({ where: { id } });
  res.json({ deleted: true });
});

metadataRouter.get("/musicbrainz", async (req, res) => {
  const discid = req.query.discid as string | undefined;
  if (!discid) {
    res.status(400).json({ error: "Paramètre discid manquant" });
    return;
  }
  try {
    const url = `https://musicbrainz.org/ws/2/discid/${encodeURIComponent(discid)}?fmt=json&inc=recordings+artist-credits`;
    const response = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
    if (response.status === 404) {
      res.json({ results: [] });
      return;
    }
    if (!response.ok) {
      res.status(502).json({ error: `MusicBrainz a répondu ${response.status}` });
      return;
    }
    const data = (await response.json()) as any;
    // A disc id matching several pressings/reissues comes back with a
    // top-level `releases` array; one matching exactly one release comes
    // back as that release object directly — normalize both shapes.
    const releases: any[] = data.releases ?? [data];
    res.json({
      results: releases.map((r) => ({
        releaseId: r.id,
        title: r.title,
        artist: (r["artist-credit"] ?? []).map((ac: any) => ac.name).join(", ") || "Artiste inconnu",
        year: r.date ? Number(String(r.date).slice(0, 4)) : null,
        tracks: (r.media?.[0]?.tracks ?? []).map((t: any) => ({
          number: Number(t.number ?? t.position),
          title: t.title ?? t.recording?.title ?? `Piste ${t.number ?? t.position}`,
        })),
      })),
    });
  } catch (err) {
    res.status(502).json({ error: (err as Error).message });
  }
});

/** Le fournisseur TMDb, s'il est activé et a une clé. */
async function tmdbProvider() {
  const p = await prisma.metadataProvider.findFirst({ where: { kind: "tmdb", enabled: true } });
  if (!p || !p.apiKey) return null;
  return p;
}

metadataRouter.get("/tmdb/shows", async (req, res) => {
  try {
    const q = String(req.query.q ?? "").trim();
    if (!q) {
      res.status(400).json({ error: "Nom de série manquant" });
      return;
    }
    const provider = await tmdbProvider();
    if (!provider) {
      res.status(503).json({ error: "TMDb n'est pas activé ou n'a pas de clé (onglet Fournisseurs)" });
      return;
    }
    res.json({ shows: await tmdbSearchShows(provider, q) });
  } catch (err) {
    console.error("[metadata] tmdb shows failed", err);
    res.status(502).json({ error: (err as Error).message });
  }
});

metadataRouter.get("/tmdb/episodes", async (req, res) => {
  try {
    const showId = Number(req.query.showId);
    const season = Number(req.query.season);
    if (!Number.isInteger(showId) || !Number.isInteger(season)) {
      res.status(400).json({ error: "showId ou season invalide" });
      return;
    }
    const provider = await tmdbProvider();
    if (!provider) {
      res.status(503).json({ error: "TMDb n'est pas activé ou n'a pas de clé (onglet Fournisseurs)" });
      return;
    }
    const episodes = await tmdbSeasonEpisodes(provider, showId, season);
    if (!episodes) {
      res.status(404).json({ error: `Saison ${season} introuvable sur TMDb` });
      return;
    }
    res.json({ episodes });
  } catch (err) {
    console.error("[metadata] tmdb episodes failed", err);
    res.status(502).json({ error: (err as Error).message });
  }
});

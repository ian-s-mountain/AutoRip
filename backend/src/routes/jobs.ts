import { Router, type Response } from "express";
import { access, rmdir } from "node:fs/promises";
import path from "node:path";
import { prisma } from "../db.js";
import { moveIntoLibrary } from "../services/jobRunner.js";
import { ensureParentDir, isInRipStaging, serieLibraryPath } from "../services/paths.js";

export const jobsRouter = Router();

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function exists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

/** Un épisode de série terminé dont le fichier attend encore dans Rip/. */
async function loadStagedEpisode(id: string) {
  const job = await prisma.job.findUnique({ where: { id } });
  if (!job) throw new HttpError(404, "Rip introuvable");
  if (job.type !== "serie" || job.status !== "done") {
    throw new HttpError(400, "Seuls les épisodes de série terminés peuvent être modifiés ou rangés");
  }
  if (!isInRipStaging(job.outputPath)) {
    throw new HttpError(409, "Cet épisode n'est plus dans Rip/ (déjà rangé ?)");
  }
  if (!(await exists(job.outputPath!))) {
    throw new HttpError(410, `Fichier introuvable : ${job.outputPath}`);
  }
  return job;
}

/** Déplace un épisode de Rip/ vers Séries/<Nom>/Saison XX/. N'écrase jamais un fichier existant. */
async function rangerEpisode(id: string) {
  const job = await loadStagedEpisode(id);
  if (job.season == null || job.episode == null) {
    throw new HttpError(400, "Saison et épisode doivent être renseignés");
  }
  const from = job.outputPath!;
  const to = serieLibraryPath(job.name, job.season, job.episode, job.episodeTitle);
  if (await exists(to)) {
    throw new HttpError(409, `Existe déjà dans Séries : ${path.basename(to)}`);
  }
  await ensureParentDir(to);
  await moveIntoLibrary(from, to);
  // Rip/<Nom>/ devenu vide : on le retire (rmdir échoue sans dommage s'il reste des fichiers).
  await rmdir(path.dirname(from)).catch(() => {});
  return prisma.job.update({ where: { id }, data: { outputPath: to } });
}

function sendError(res: Response, err: unknown, where: string) {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  console.error(`[jobs] ${where} failed`, err);
  res.status(500).json({ error: (err as Error)?.message ?? "Erreur interne" });
}

jobsRouter.get("/", async (_req, res) => {
  try {
    const jobs = await prisma.job.findMany({ orderBy: { createdAt: "desc" }, take: 100 });
    res.json(jobs);
  } catch (err) {
    sendError(res, err, "list");
  }
});

/** Range d'un coup tous les épisodes d'une série encore dans Rip/. */
jobsRouter.post("/ranger-serie", async (req, res) => {
  try {
    const name = typeof req.body?.name === "string" ? req.body.name : "";
    if (!name) throw new HttpError(400, "Nom de série manquant");
    const jobs = await prisma.job.findMany({
      where: { type: "serie", status: "done", name },
      orderBy: [{ season: "asc" }, { episode: "asc" }],
    });
    const results: { id: string; ok: boolean; outputPath?: string | null; error?: string }[] = [];
    for (const j of jobs.filter((x) => isInRipStaging(x.outputPath))) {
      try {
        const updated = await rangerEpisode(j.id);
        results.push({ id: j.id, ok: true, outputPath: updated.outputPath });
      } catch (err) {
        results.push({ id: j.id, ok: false, error: (err as Error).message });
      }
    }
    res.json({ results });
  } catch (err) {
    sendError(res, err, "ranger-serie");
  }
});

jobsRouter.get("/:id", async (req, res) => {
  try {
    const job = await prisma.job.findUnique({ where: { id: req.params.id } });
    if (!job) throw new HttpError(404, "Job introuvable");
    res.json(job);
  } catch (err) {
    sendError(res, err, "get");
  }
});

/** Corrige nom de série, saison, épisode, titre — tant que le fichier est dans Rip/. */
jobsRouter.patch("/:id", async (req, res) => {
  try {
    await loadStagedEpisode(req.params.id);
    const b = req.body ?? {};
    const data: { name?: string; season?: number; episode?: number; episodeTitle?: string | null } = {};
    if (b.name !== undefined) {
      const name = String(b.name).trim();
      if (!name) throw new HttpError(400, "Le nom de la série ne peut pas être vide");
      data.name = name;
    }
    for (const key of ["season", "episode"] as const) {
      if (b[key] !== undefined) {
        const n = Number(b[key]);
        if (!Number.isInteger(n) || n < 0 || n > 999) {
          throw new HttpError(400, key === "season" ? "Saison invalide" : "Épisode invalide");
        }
        data[key] = n;
      }
    }
    if (b.episodeTitle !== undefined) {
      const t = b.episodeTitle === null ? "" : String(b.episodeTitle).trim();
      data.episodeTitle = t || null;
    }
    const job = await prisma.job.update({ where: { id: req.params.id }, data });
    res.json(job);
  } catch (err) {
    sendError(res, err, "patch");
  }
});

jobsRouter.post("/:id/ranger", async (req, res) => {
  try {
    res.json(await rangerEpisode(req.params.id));
  } catch (err) {
    sendError(res, err, "ranger");
  }
});

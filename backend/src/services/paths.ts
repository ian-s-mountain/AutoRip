import { mkdir } from "node:fs/promises";
import path from "node:path";

const OUTPUT_ROOT = process.env.OUTPUT_ROOT ?? "/output";
const TMP_DIR = path.join(OUTPUT_ROOT, ".rip_tmp");

const OUTPUT_ROOT_MUSIC = process.env.OUTPUT_ROOT_MUSIC ?? "/output-music";
const TMP_MUSIC_DIR = path.join(OUTPUT_ROOT_MUSIC, ".rip_tmp");

// Strips characters that are awkward in filenames on the target share/media server.
export function sanitizeFilename(input: string): string {
  return input.replace(/[/\\:*?"<>|]/g, "").trim();
}

export function tempOutputPath(jobId: string): string {
  return path.join(TMP_DIR, `${jobId}.mkv`);
}

export function filmOutputPath(name: string, year?: number | null): string {
  const base = year ? `${sanitizeFilename(name)} (${year})` : sanitizeFilename(name);
  return path.join(OUTPUT_ROOT, "Films", `${base} [DVDRip].mkv`);
}

export function serieOutputPath(name: string, season: number, episode: number): string {
  const showFolder = sanitizeFilename(name);
  const seasonStr = String(season).padStart(2, "0");
  const episodeStr = String(episode).padStart(2, "0");
  return path.join(
    OUTPUT_ROOT,
    "Rip",
    showFolder,
    `${showFolder} - S${seasonStr}E${episodeStr} [DVDRip].mkv`
  );
}

/** Rangement définitif : Séries/<Nom>/Saison XX/<Nom> - SxxEyy[ - Titre].mkv */
export function serieLibraryPath(
  name: string,
  season: number,
  episode: number,
  episodeTitle?: string | null
): string {
  const showFolder = sanitizeFilename(name);
  const seasonStr = String(season).padStart(2, "0");
  const episodeStr = String(episode).padStart(2, "0");
  const title = episodeTitle ? sanitizeFilename(episodeTitle).replace(/\s+/g, " ") : "";
  return path.join(
    OUTPUT_ROOT,
    "Séries",
    showFolder,
    `Saison ${seasonStr}`,
    `${showFolder} - S${seasonStr}E${episodeStr}${title ? ` - ${title}` : ""}.mkv`
  );
}

/** Vrai si le fichier est encore dans la zone d'attente Rip/. */
export function isInRipStaging(filePath: string | null): boolean {
  if (!filePath) return false;
  const rel = path.relative(path.join(OUTPUT_ROOT, "Rip"), filePath);
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
}

export async function ensureParentDir(filePath: string): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
}

export async function ensureTmpDir(): Promise<void> {
  await mkdir(TMP_DIR, { recursive: true });
}

export function tempFlacPath(jobId: string): string {
  return path.join(TMP_MUSIC_DIR, `${jobId}.flac`);
}

export function cdTrackOutputPath(
  albumArtist: string,
  album: string,
  year: number | null | undefined,
  trackNumber: number,
  trackTitle: string
): string {
  const albumFolder = year ? `${sanitizeFilename(album)} (${year})` : sanitizeFilename(album);
  const trackStr = String(trackNumber).padStart(2, "0");
  return path.join(
    OUTPUT_ROOT_MUSIC,
    sanitizeFilename(albumArtist),
    albumFolder,
    `${trackStr} - ${sanitizeFilename(trackTitle)}.flac`
  );
}

export async function ensureMusicTmpDir(): Promise<void> {
  await mkdir(TMP_MUSIC_DIR, { recursive: true });
}

export { OUTPUT_ROOT, OUTPUT_ROOT_MUSIC };

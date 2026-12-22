import { spawn } from "node:child_process";
import { constants as fsConstants } from "node:fs";
import { open, readFile, realpath, type FileHandle } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DEVICE } from "./discStatus.js";
import { ScanError } from "./processUtil.js";

/**
 * AutoRip only copies discs without technical protection measures. This check
 * runs before every DVD analysis and again before every DVD rip, so neither
 * the UI nor a direct API call can start HandBrakeCLI on a protected disc.
 *
 * It only looks for protection, it never works around it: no key is
 * requested, nothing is decrypted. Two independent signals are used:
 *  1. the protection flag announced by the drive (pressed CSS discs);
 *  2. the "scrambled" bits of the video packs themselves, sampled over the
 *     whole disc (protected content burned on a blank disc has no flag).
 * When neither gives a reliable answer, the disc is refused.
 *
 * Do not rely on libdvdread's "Encrypted DVD support unavailable" message
 * instead: it is printed for every disc when no decryption library is
 * installed, protected or not.
 */

export const PROTECTED_MESSAGE = "Disque protégé : AutoRip ne copie que les disques sans protection.";
export const UNVERIFIED_MESSAGE =
  "Impossible de vérifier que ce disque est sans protection : AutoRip ne le copie pas. Nettoie le disque et réessaie.";

const SECTOR = 2048;
/** Sectors read at each sampled position. */
const WINDOW = 16;
/** Positions spread evenly over the disc. */
const SPREAD_WINDOWS = 96;
/** The start of the disc, where a short video sits, is sampled more densely. */
const HEAD_SECTORS = 4096;
const HEAD_WINDOWS = 32;
/** Each unreadable position costs several seconds of drive retries. */
const MAX_READ_ERRORS = 5;

const FLAG_TOOL = fileURLToPath(new URL("../../tools/dvd-copyright-flag.pl", import.meta.url));

/** Protection flag announced by the drive, or null if it cannot be read. */
function readCopyrightFlag(): Promise<number | null> {
  return new Promise((resolve) => {
    const proc = spawn("perl", [FLAG_TOOL, DEVICE]);
    let out = "";
    let err = "";
    proc.stdout.on("data", (c) => (out += c.toString()));
    proc.stderr.on("data", (c) => (err += c.toString()));
    proc.on("error", (e) => {
      console.error(`[discProtection] could not run perl: ${e.message}`);
      resolve(null);
    });
    proc.on("close", (code) => {
      const text = out.trim();
      if (code === 0 && /^\d+$/.test(text)) return resolve(Number(text));
      console.error(`[discProtection] protection flag not available: ${err.trim()}`);
      resolve(null);
    });
  });
}

export type SectorKind = "clear" | "scrambled" | "other";

/**
 * Reads the PES_scrambling_control bits of one 2048-byte MPEG program stream
 * pack. "other" is anything that is not an audio/video pack (menus data,
 * navigation packs, file system…).
 */
export function classifySector(s: Uint8Array): SectorKind {
  if (s[0] !== 0 || s[1] !== 0 || s[2] !== 1 || s[3] !== 0xba || (s[4] & 0xc0) !== 0x40) return "other";
  const pes = 14 + (s[13] & 0x07); // pack header + stuffing
  if (s[pes] !== 0 || s[pes + 1] !== 0 || s[pes + 2] !== 1) return "other";
  const id = s[pes + 3];
  const audioOrVideo = id === 0xbd || (id >= 0xc0 && id <= 0xef);
  if (!audioOrVideo || (s[pes + 6] & 0xc0) !== 0x80) return "other";
  return (s[pes + 6] & 0x30) !== 0 ? "scrambled" : "clear";
}

/** Number of sectors to sample, from the kernel (drive) or the file size (disc image). */
async function sectorCount(fh: FileHandle): Promise<number> {
  const st = await fh.stat();
  if (!st.isBlockDevice()) return Math.floor(st.size / SECTOR);
  const name = path.basename(await realpath(DEVICE));
  const blocks = Number((await readFile(`/sys/class/block/${name}/size`, "utf8")).trim());
  return Math.floor((blocks * 512) / SECTOR);
}

/** First sector of each window to read, in increasing order. */
export function samplePositions(total: number): number[] {
  const last = Math.max(0, total - WINDOW);
  const positions = new Set<number>();
  const head = Math.min(last, HEAD_SECTORS);
  for (let i = 0; i < HEAD_WINDOWS; i++) positions.add(Math.floor((head * i) / HEAD_WINDOWS));
  for (let i = 0; i < SPREAD_WINDOWS; i++) positions.add(Math.floor((last * i) / (SPREAD_WINDOWS - 1)));
  return [...positions].sort((a, b) => a - b);
}

interface Sampling {
  clear: number;
  scrambled: number;
  readErrors: number;
}

async function sampleContent(signal: AbortSignal): Promise<Sampling> {
  const result: Sampling = { clear: 0, scrambled: 0, readErrors: 0 };
  const fh = await open(DEVICE, fsConstants.O_RDONLY | fsConstants.O_NONBLOCK);
  try {
    const buf = Buffer.alloc(WINDOW * SECTOR);
    for (const position of samplePositions(await sectorCount(fh))) {
      signal.throwIfAborted();
      let bytesRead = 0;
      try {
        ({ bytesRead } = await fh.read(buf, 0, buf.length, position * SECTOR));
      } catch {
        // A drive refuses to read the scrambled sectors of a protected disc; a scratch gives the same error.
        if (++result.readErrors >= MAX_READ_ERRORS) break;
        continue;
      }
      for (let o = 0; o + SECTOR <= bytesRead; o += SECTOR) {
        const kind = classifySector(buf.subarray(o, o + SECTOR));
        if (kind === "clear") result.clear++;
        else if (kind === "scrambled") result.scrambled++;
      }
      if (result.scrambled > 0) break;
    }
    return result;
  } finally {
    await fh.close();
  }
}

/**
 * Resolves only if the disc in the drive is a video DVD without protection.
 * Otherwise rejects with a ScanError ("protected", "unverified" or
 * "no-titles"). Rejects with the signal's reason when aborted.
 * The caller must hold the drive lock.
 */
export async function assertDiscUnprotected(signal: AbortSignal): Promise<void> {
  const flag = await readCopyrightFlag();
  signal.throwIfAborted();
  // 2 (CPRM) describes a recordable medium that may carry an ordinary home
  // video: the content decides. Any other non-zero value is a refusal.
  if (flag !== null && flag !== 0 && flag !== 2) {
    console.log(`[discProtection] refused: the drive announces protection type ${flag}`);
    throw new ScanError("protected", PROTECTED_MESSAGE, `Protection annoncée par le lecteur (type ${flag}).`);
  }

  let sampling: Sampling;
  try {
    sampling = await sampleContent(signal);
  } catch (err) {
    if (signal.aborted) throw err;
    throw new ScanError("unverified", UNVERIFIED_MESSAGE, (err as Error)?.message ?? String(err));
  }
  const detail = `Indicateur du lecteur : ${flag ?? "illisible"} ; blocs vidéo en clair : ${sampling.clear}, brouillés : ${sampling.scrambled} ; erreurs de lecture : ${sampling.readErrors}.`;
  console.log(`[discProtection] ${detail}`);

  if (sampling.scrambled > 0) throw new ScanError("protected", PROTECTED_MESSAGE, detail);
  // Without the drive's flag, a read error may be a refused protected sector.
  if (sampling.readErrors > 0 && (flag === null || sampling.clear === 0)) {
    throw new ScanError("unverified", UNVERIFIED_MESSAGE, detail);
  }
  if (sampling.clear === 0) {
    throw new ScanError("no-titles", "Aucune vidéo trouvée sur ce disque. Est-ce bien un DVD vidéo ?", detail);
  }
}

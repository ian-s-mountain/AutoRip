import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { DEVICE } from "./discStatus.js";
import { computeDiscId } from "./musicbrainzDiscId.js";
import { ScanError, terminate, type ScanHandle } from "./processUtil.js";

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

const SECTORS_PER_SECOND = 75;

/**
 * `cdparanoia -Q` prints the audio TOC to stderr (not stdout) as a table:
 *   "  1.    17820 [03:57.45]        0 [00:00.00]    no   no  2"
 * columns are: track#, length-in-sectors, [length mm:ss.ff], begin-sector,
 * [begin mm:ss.ff], copy-permitted, pre-emphasis, channels. Only the leading
 * track number / length / begin sectors are parsed here.
 */
const TRACK_LINE_RE = /^\s*(\d+)\.\s+(\d+)\s+\[[^\]]+\]\s+(\d+)\s+\[[^\]]+\]/;

/**
 * Reads the CD's table of contents in the background. Same contract as
 * startDiscScan(): the promise settles once cdparanoia has exited, `abort`
 * stops it and makes the promise reject with a ScanError.
 */
export function startCdScan(): ScanHandle<CdScanResult> {
  const proc = spawn("cdparanoia", ["-d", DEVICE, "-Q"]);
  let abortReason: "timeout" | "cancelled" | null = null;

  const promise = new Promise<CdScanResult>((resolve, reject) => {
    let rawStderr = "";
    let settled = false;
    proc.stdout.on("data", () => {});
    proc.stderr.on("data", (chunk) => {
      rawStderr += chunk.toString();
    });
    proc.on("error", (err) => {
      if (settled) return;
      settled = true;
      reject(new ScanError("tool", `Impossible de lancer cdparanoia : ${err.message}`));
    });
    proc.on("close", () => {
      if (settled) return;
      settled = true;
      if (abortReason) {
        reject(
          abortReason === "cancelled"
            ? new ScanError("cancelled", "Analyse arrêtée à ta demande.")
            : new ScanError(
                "timeout",
                "La lecture de la table des pistes n'a pas abouti dans le temps imparti : le CD semble abîmé ou illisible.",
                rawStderr.slice(-1500)
              )
        );
        return;
      }
      const tracks: CdTrack[] = [];
      for (const line of rawStderr.split("\n")) {
        const m = TRACK_LINE_RE.exec(line);
        if (!m) continue;
        const lengthSector = Number(m[2]);
        tracks.push({
          number: Number(m[1]),
          startSector: Number(m[3]),
          lengthSector,
          durationSeconds: lengthSector / SECTORS_PER_SECOND,
        });
      }
      if (tracks.length === 0) {
        console.error("[scanCd] no audio tracks parsed. stderr:\n", rawStderr);
        reject(new ScanError("no-titles", "cdparanoia n'a détecté aucune piste audio sur ce disque.", rawStderr.slice(-1500)));
        return;
      }
      const leadoutSector = Math.max(...tracks.map((t) => t.startSector + t.lengthSector));
      const discId = computeDiscId({
        trackOffsets: tracks.map((t) => t.startSector + 150),
        leadoutOffset: leadoutSector + 150,
      });
      resolve({ tracks, discId });
    });
  });

  return {
    promise,
    abort: (reason) => {
      if (!abortReason) abortReason = reason;
      terminate(proc);
    },
  };
}

export interface CdTrackTag {
  trackNumber: number;
  trackTitle: string;
  albumArtist: string;
  album: string;
  year?: number;
}

export interface CdRipProgress {
  percent: number;
}

export function startCdRip(
  tag: CdTrackTag,
  outputPath: string,
  onProgress: (p: CdRipProgress) => void
): { promise: Promise<void>; kill: () => void } {
  let currentProc: ReturnType<typeof spawn> | null = null;
  let killed = false;
  let scratchDir: string | null = null;

  const promise = (async () => {
    scratchDir = await mkdtemp(path.join(tmpdir(), "autorip-cd-"));
    const scratchWav = path.join(scratchDir, "track.wav");

    try {
      if (killed) throw new Error("Annulé");
      await new Promise<void>((resolve, reject) => {
        const proc = spawn("cdparanoia", ["-d", DEVICE, String(tag.trackNumber), scratchWav]);
        currentProc = proc;
        let rawStderr = "";
        proc.stderr.on("data", (chunk) => {
          rawStderr += chunk.toString();
        });
        proc.on("error", reject);
        proc.on("close", (code) => {
          if (killed) {
            reject(new Error("Annulé"));
            return;
          }
          if (code === 0) {
            resolve();
            return;
          }
          console.error(`[startCdRip] cdparanoia stderr tail:\n${rawStderr.slice(-2000)}`);
          reject(new Error(`cdparanoia exited with code ${code}`));
        });
      });
      onProgress({ percent: 50 });

      const flacArgs = [
        "--best",
        "-o", outputPath,
        `--tag=ARTIST=${tag.albumArtist}`,
        `--tag=ALBUM=${tag.album}`,
        `--tag=TITLE=${tag.trackTitle}`,
        // Zero-padded: some MPD-based players sort the
        // album tracklist by this tag as a plain string, not numerically —
        // an unpadded "10" sorts before "2" and scrambles the track order.
        `--tag=TRACKNUMBER=${String(tag.trackNumber).padStart(2, "0")}`,
      ];
      if (tag.year) flacArgs.push(`--tag=DATE=${tag.year}`);
      flacArgs.push(scratchWav);

      if (killed) throw new Error("Annulé");
      await new Promise<void>((resolve, reject) => {
        const proc = spawn("flac", flacArgs);
        currentProc = proc;
        let rawStderr = "";
        // flac prints a repeatedly-updated "NN% complete" line to stderr —
        // same text-progress fallback style as HandBrakeCLI's stderr parsing.
        const progressRe = /(\d+)% complete/;
        proc.stderr.on("data", (chunk) => {
          const text = chunk.toString();
          rawStderr += text;
          const match = progressRe.exec(text);
          if (match) onProgress({ percent: 50 + Math.round(Number(match[1]) / 2) });
        });
        proc.on("error", reject);
        proc.on("close", (code) => {
          if (killed) {
            reject(new Error("Annulé"));
            return;
          }
          if (code === 0) {
            resolve();
            return;
          }
          console.error(`[startCdRip] flac stderr tail:\n${rawStderr.slice(-2000)}`);
          reject(new Error(`flac exited with code ${code}`));
        });
      });
      onProgress({ percent: 100 });
    } finally {
      currentProc = null;
      if (scratchDir) await rm(scratchDir, { recursive: true, force: true });
    }
  })();

  return {
    promise,
    kill: () => {
      killed = true;
      if (currentProc) terminate(currentProc);
    },
  };
}

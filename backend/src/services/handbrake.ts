import { spawn } from "node:child_process";
import { assertDiscUnprotected } from "./discProtection.js";
import { DEVICE } from "./discStatus.js";
import { ScanError, terminate, type ScanHandle } from "./processUtil.js";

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

/**
 * HandBrakeCLI's `--json` output is NOT one-JSON-object-per-line: each
 * message is pretty-printed (spans many lines) and prefixed with a plain
 * -text label ("Version: ", "JSON Title Set: ", "Progress: ", ...) that
 * isn't itself part of the JSON — see HandBrake/HandBrake#4377. This scans
 * character-by-character (string-aware, so braces inside quoted values
 * don't throw off the count) and emits one parsed object per balanced
 * top-level {...} block, ignoring whatever text precedes it.
 */
class JsonBlockExtractor {
  private buffer = "";
  private scanPos = 0;
  private depth = 0;
  private start = -1;
  private inString = false;
  private escape = false;

  feed(chunk: string): any[] {
    this.buffer += chunk;
    const results: any[] = [];
    while (this.scanPos < this.buffer.length) {
      const c = this.buffer[this.scanPos];
      if (this.inString) {
        if (this.escape) this.escape = false;
        else if (c === "\\") this.escape = true;
        else if (c === '"') this.inString = false;
      } else if (c === '"') {
        this.inString = true;
      } else if (c === "{") {
        if (this.depth === 0) this.start = this.scanPos;
        this.depth++;
      } else if (c === "}") {
        this.depth--;
        if (this.depth === 0 && this.start >= 0) {
          const candidate = this.buffer.slice(this.start, this.scanPos + 1);
          try {
            results.push(JSON.parse(candidate));
          } catch {
            // malformed/partial block — ignore
          }
          this.buffer = this.buffer.slice(this.scanPos + 1);
          this.scanPos = -1;
          this.start = -1;
        }
      }
      this.scanPos++;
    }
    return results;
  }
}
/**
 * Lines HandBrake (libdvdread/libdvdnav) prints when the drive cannot read a
 * sector. On a scratched disc they come in bursts, each one
 * costing several seconds of drive retries ("Medium Error / L-EC
 * uncorrectable" in the host kernel log).
 */
const READ_ERROR_RE = /read error|error reading|can'?t read|cannot read|unable to read|read failed|input\/output error|i\/o error|medium error/i;

function countReadErrors(text: string): number {
  let n = 0;
  for (const line of text.split("\n")) if (READ_ERROR_RE.test(line)) n++;
  return n;
}

/** Keeps only the end of a growing log, so a long scan cannot eat memory. */
function appendTail(buffer: string, text: string, max = 20_000): string {
  const next = buffer + text;
  return next.length > max ? next.slice(-max) : next;
}

/**
 * Analyses the DVD in the background: first the protection check, and only if
 * the disc is unprotected, HandBrakeCLI's scan. Same contract as below.
 */
export function startDiscScan(onReadErrors?: (total: number) => void): ScanHandle<ScanResult> {
  const checking = new AbortController();
  let scan: ScanHandle<ScanResult> | null = null;

  const promise = (async () => {
    await assertDiscUnprotected(checking.signal);
    checking.signal.throwIfAborted();
    scan = startHandBrakeScan(onReadErrors);
    return scan.promise;
  })();

  return {
    promise,
    abort: (reason) => {
      if (scan) scan.abort(reason);
      else
        checking.abort(
          reason === "cancelled"
            ? new ScanError("cancelled", "Analyse arrêtée à ta demande.")
            : new ScanError("timeout", "L'analyse n'a pas abouti dans le temps imparti. Le disque est peut-être abîmé : nettoie-le et réessaie.")
        );
    },
  };
}

/**
 * Runs HandBrakeCLI's scan. The returned promise settles only once
 * HandBrakeCLI has exited, so the caller can keep the drive locked until the
 * process is really gone (no orphan still reading the disc). `abort` stops it
 * (SIGTERM, then SIGKILL) and makes the promise reject with a ScanError.
 */
function startHandBrakeScan(onReadErrors?: (total: number) => void): ScanHandle<ScanResult> {
  // -t 0 is required to enumerate ALL titles — plain --scan only probes the
  // first/main title.
  const args = ["-i", DEVICE, "-t", "0", "--scan", "--json", "--min-duration", "10"];
  const proc = spawn("HandBrakeCLI", args);
  let abortReason: "timeout" | "cancelled" | null = null;

  const promise = new Promise<ScanResult>((resolve, reject) => {
    const extractor = new JsonBlockExtractor();
    let titleList: any[] | null = null;
    let stdoutTail = "";
    let stderrTail = "";
    let stderrPartial = "";
    let readErrors = 0;
    let settled = false;

    proc.stdout.on("data", (chunk) => {
      const text = chunk.toString();
      stdoutTail = appendTail(stdoutTail, text);
      for (const msg of extractor.feed(text)) {
        if (msg?.TitleList) titleList = msg.TitleList;
        else if (msg?.State === "WORKDONE" && msg?.TitleSet?.TitleList) {
          titleList = msg.TitleSet.TitleList;
        }
      }
    });
    proc.stderr.on("data", (chunk) => {
      const text = chunk.toString();
      stderrTail = appendTail(stderrTail, text);
      // Count on whole lines only (a chunk may end mid-line).
      const lines = (stderrPartial + text).split("\n");
      stderrPartial = lines.pop() ?? "";
      const found = countReadErrors(lines.join("\n"));
      if (found > 0) {
        readErrors += found;
        onReadErrors?.(readErrors);
      }
    });

    proc.on("error", (err) => {
      if (settled) return;
      settled = true;
      reject(new ScanError("tool", `Impossible de lancer HandBrakeCLI : ${err.message}`));
    });
    proc.on("close", (code, signal) => {
      if (settled) return;
      settled = true;
      if (abortReason) {
        console.error(`[scanDisc] stopped (${abortReason}) after ${readErrors} read error(s). stderr tail:\n${stderrTail.slice(-2000)}`);
        reject(
          abortReason === "cancelled"
            ? new ScanError("cancelled", "Analyse arrêtée à ta demande.")
            : new ScanError(
                "timeout",
                readErrors > 0
                  ? `Le disque semble abîmé : l'analyse n'a pas abouti dans le temps imparti (${readErrors} erreur(s) de lecture). Nettoie le disque et réessaie, ou essaie un autre exemplaire.`
                  : "L'analyse n'a pas abouti dans le temps imparti. Le disque est peut-être abîmé : nettoie-le et réessaie.",
                stderrTail.slice(-2000)
              )
        );
        return;
      }
      if (!titleList || titleList.length === 0) {
        // Logged in full for `docker logs` — the scan output shape varies
        // enough across HandBrake builds that this is the fastest way to
        // diagnose a mismatch without shelling into the container.
        console.error(`[scanDisc] no title found (exit code ${code}, signal ${signal}). stdout tail:\n`, stdoutTail);
        console.error("[scanDisc] stderr tail:\n", stderrTail);
        const detail = `HandBrakeCLI exit code ${code}. ${(stderrTail || stdoutTail).slice(-1500)}`;
        reject(
          readErrors > 0
            ? new ScanError(
                "damaged",
                `Le disque semble abîmé : aucun titre vidéo n'a pu être lu (${readErrors} erreur(s) de lecture).`,
                detail
              )
            : new ScanError("no-titles", "Aucun titre vidéo trouvé sur ce disque. Est-ce bien un DVD vidéo ?", detail)
        );
        return;
      }
      const titles: TitleInfo[] = titleList.map((t: any) => ({
        index: t.Index,
        durationSeconds: (t.Duration?.Hours ?? 0) * 3600 + (t.Duration?.Minutes ?? 0) * 60 + (t.Duration?.Seconds ?? 0),
        audioTracks: (t.AudioList ?? []).map((a: any, i: number) => ({
          id: i + 1,
          language: a.Language ?? "Inconnu",
          languageCode: a.LanguageCode ?? "und",
          codec: a.CodecName ?? a.Codec ?? "unknown",
        })),
        subtitleTracks: (t.SubtitleList ?? []).map((s: any, i: number) => ({
          id: i + 1,
          language: s.Language ?? "Inconnu",
          languageCode: s.LanguageCode ?? "und",
          codec: s.Format ?? "unknown",
        })),
      }));
      const mainFeature = titles.reduce((best, t) => (t.durationSeconds > best.durationSeconds ? t : best), titles[0]);
      resolve({ titles, mainFeatureIndex: mainFeature?.index ?? titles[0]?.index ?? 1 });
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

/**
 * Maps the UI's 0-100 "quality" slider to HandBrake's -q value.
 * Both x264/x265 (RF) and QSV h264/h265 (ICQ) use a lower-is-better scale
 * in roughly the same 16 (near-lossless, large) .. 28 (small, softer) range
 * for DVD-resolution sources — verify/tune after the first real encode.
 */
export function mapQualityToRF(quality: number): number {
  const clamped = Math.max(0, Math.min(100, quality));
  return Math.round(28 - (clamped / 100) * (28 - 16));
}

export interface RipOptions {
  titleIndex: number;
  audioTrackIds: number[];
  subtitleTrackIds: number[];
  encoder: "qsv_h264" | "x264" | "x265";
  quality: number; // 0-100, mapped internally
  outputPath: string;
}

export interface RipProgress {
  percent: number;
  etaSeconds: number | null;
}

export function startRip(
  opts: RipOptions,
  onProgress: (p: RipProgress) => void
): { promise: Promise<void>; kill: () => void } {
  const rf = mapQualityToRF(opts.quality);
  const args = [
    "-i", DEVICE,
    "-t", String(opts.titleIndex),
    "-o", opts.outputPath,
    "-e", opts.encoder,
    "-q", String(rf),
    "--deinterlace=default",
    "--json",
  ];
  // Passing "-a \"\"" / "-s \"\"" (empty string) when a disc has no tracks of
  // that kind is an invalid argument to HandBrakeCLI — only add the flag when
  // there's actually something to select.
  if (opts.audioTrackIds.length > 0) args.push("-a", opts.audioTrackIds.join(","));
  if (opts.subtitleTrackIds.length > 0) {
    args.push("-s", opts.subtitleTrackIds.join(","), "--subtitle-burned=none");
  }

  const proc = spawn("HandBrakeCLI", args);
  const extractor = new JsonBlockExtractor();

  // Fallback for HandBrake builds whose --json progress schema doesn't match
  // what's parsed below: classic human-readable percent from stderr, e.g.
  // "Encoding: task 1 of 1, 42.13 %".
  const textProgressRe = /Encoding:.*?(\d+(?:\.\d+)?)\s*%/;

  let rawStderr = "";
  let readErrors = 0;

  const promise = new Promise<void>((resolve, reject) => {
    proc.stdout.on("data", (chunk) => {
      for (const msg of extractor.feed(chunk.toString())) {
        const working = msg?.Working ?? (msg?.State === "WORKING" ? msg : null);
        if (working && (working.Progress !== undefined || working.Percent !== undefined)) {
          const fraction = working.Progress ?? (working.Percent ?? 0) / 100;
          onProgress({
            percent: Math.round(fraction * 100),
            etaSeconds: working.ETASeconds ?? null,
          });
        }
      }
    });
    proc.stderr.on("data", (chunk) => {
      const text = chunk.toString();
      rawStderr = appendTail(rawStderr, text);
      readErrors += countReadErrors(text);
      const match = textProgressRe.exec(text);
      if (match) onProgress({ percent: Math.round(Number(match[1])), etaSeconds: null });
    });

    proc.on("error", (err) => reject(new Error(`Impossible de lancer HandBrakeCLI : ${err.message}`)));
    proc.on("close", (code, signal) => {
      if (code === 0) {
        resolve();
        return;
      }
      console.error(`[startRip] HandBrakeCLI args: ${JSON.stringify(args)}`);
      console.error(`[startRip] stderr tail:\n${rawStderr.slice(-2000)}`);
      const how = code !== null ? `avec le code ${code}` : `par le signal ${signal}`;
      const hint = readErrors > 0 ? ` (${readErrors} erreur(s) de lecture : le disque semble abîmé)` : "";
      reject(new Error(`HandBrakeCLI s'est arrêté ${how}${hint}`));
    });
  });

  return { promise, kill: () => terminate(proc) };
}

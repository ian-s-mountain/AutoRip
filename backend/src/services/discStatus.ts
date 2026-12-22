import { spawn } from "node:child_process";
import { terminate } from "./processUtil.js";

const DEVICE = process.env.DISC_DEVICE ?? "/dev/sr0";

export type DiscKind = "dvd" | "audio-cd" | "unknown";

export interface DiscState {
  present: boolean;
  kind: DiscKind | null;
}

function queryDiscProperties(): Promise<Map<string, string>> {
  return new Promise((resolve) => {
    const proc = spawn("udevadm", ["info", "--query=property", `--name=${DEVICE}`]);
    let out = "";
    proc.stdout.on("data", (chunk) => (out += chunk.toString()));
    proc.on("error", () => resolve(new Map()));
    proc.on("close", () => {
      const props = new Map<string, string>();
      for (const line of out.split("\n")) {
        const eq = line.indexOf("=");
        if (eq === -1) continue;
        props.set(line.slice(0, eq), line.slice(eq + 1));
      }
      resolve(props);
    });
  });
}

/**
 * A disc is present only once the kernel/udev has finished reading its TOC
 * (ID_CDROM_MEDIA=1) — right after insertion the drive is still spinning up
 * and this briefly returns false, which is fine since the frontend polls.
 */
export async function isDiscPresent(): Promise<boolean> {
  const props = await queryDiscProperties();
  return props.get("ID_CDROM_MEDIA") === "1";
}

/**
 * Distinguishes an audio CD from a DVD (and from data CDs / unrecognized
 * media, which get no dedicated UI flow) using the same udev properties as
 * isDiscPresent(), plus ID_CDROM_MEDIA_DVD / ID_CDROM_MEDIA_CD /
 * ID_CDROM_MEDIA_TRACK_COUNT_AUDIO (>0 only for discs with playable audio
 * tracks — a data CD reports ID_CDROM_MEDIA_CD=1 too but has no audio tracks).
 */
function discStateFromProps(props: Map<string, string>): DiscState {
  const present = props.get("ID_CDROM_MEDIA") === "1";
  if (!present) return { present: false, kind: null };

  let kind: DiscKind = "unknown";
  if (props.get("ID_CDROM_MEDIA_DVD") === "1") {
    kind = "dvd";
  } else if (props.get("ID_CDROM_MEDIA_CD") === "1" && Number(props.get("ID_CDROM_MEDIA_TRACK_COUNT_AUDIO") ?? "0") > 0) {
    kind = "audio-cd";
  }
  return { present: true, kind };
}

export async function getDiscState(): Promise<DiscState> {
  return discStateFromProps(await queryDiscProperties());
}

/**
 * Cheap identity of the inserted disc, built only from what udev already
 * knows (no disc access): filesystem UUID/label for a DVD, track layout for
 * a CD. Used to tell whether a cached analysis still belongs to the disc in
 * the drive — a disc swapped while no browser was polling would otherwise
 * show the previous disc's titles. Two pressings of the same disc may share
 * a fingerprint, which is harmless (same content).
 */
const FINGERPRINT_KEYS = [
  "ID_CDROM_MEDIA_DVD",
  "ID_CDROM_MEDIA_CD",
  "ID_CDROM_MEDIA_SESSION_COUNT",
  "ID_CDROM_MEDIA_TRACK_COUNT",
  "ID_CDROM_MEDIA_TRACK_COUNT_AUDIO",
  "ID_CDROM_MEDIA_TRACK_COUNT_DATA",
  "ID_FS_TYPE",
  "ID_FS_UUID",
  "ID_FS_LABEL",
  "ID_FS_SIZE",
];

export interface DiscReading {
  state: DiscState;
  /** null when no disc is present. */
  fingerprint: string | null;
}

export async function readDisc(): Promise<DiscReading> {
  const props = await queryDiscProperties();
  const state = discStateFromProps(props);
  const fingerprint = state.present ? FINGERPRINT_KEYS.map((k) => props.get(k) ?? "").join("|") : null;
  return { state, fingerprint };
}

/** Never rejects and never hangs for more than ~30 s (a busy drive can make `eject` wait). */
export function ejectDisc(): Promise<void> {
  return new Promise((resolve) => {
    const proc = spawn("eject", [DEVICE]);
    const timer = setTimeout(() => {
      console.error("[ejectDisc] eject did not finish within 30 s, giving up");
      terminate(proc);
      resolve();
    }, 30_000);
    proc.on("close", (code) => {
      clearTimeout(timer);
      if (code !== 0) console.error(`[ejectDisc] eject exited with code ${code}`);
      resolve();
    });
    proc.on("error", (err) => {
      clearTimeout(timer);
      console.error("[ejectDisc] could not run eject:", err.message);
      resolve();
    });
  });
}

export { DEVICE };

import { createHash } from "node:crypto";

export interface Toc {
  /** LBA of each track's first sector, MusicBrainz convention (+150 sectors of pregap already applied). */
  trackOffsets: number[];
  /** LBA of the leadout, same +150 convention. */
  leadoutOffset: number;
}

/**
 * MusicBrainz Disc ID (https://musicbrainz.org/doc/Disc_ID_Calculation):
 * SHA-1 over the ASCII hex string of first-track, last-track, leadout offset,
 * then 99 track-offset slots (0-padded for unused ones), followed by
 * URL-safe base64 (+/= -> ._-). Deliberately reimplemented here in pure JS
 * instead of shelling out to `cd-discid` (which computes the unrelated
 * CDDB/freedb hash, not this one) or binding native libdiscid (build-risk in
 * the Docker image, contrary to this project's plain-CLI-spawn style).
 */
export function computeDiscId(toc: Toc): string {
  const firstTrack = 1;
  const lastTrack = toc.trackOffsets.length;

  const hex2 = (n: number) => n.toString(16).toUpperCase().padStart(2, "0");
  const hex8 = (n: number) => n.toString(16).toUpperCase().padStart(8, "0");

  let input = hex2(firstTrack) + hex2(lastTrack) + hex8(toc.leadoutOffset);
  for (let i = 0; i < 99; i++) {
    input += hex8(toc.trackOffsets[i] ?? 0);
  }

  const digest = createHash("sha1").update(input, "ascii").digest("base64");
  return digest.replace(/\+/g, ".").replace(/\//g, "_").replace(/=/g, "-");
}

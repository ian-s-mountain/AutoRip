import { prisma } from "../db.js";

interface BuiltinDef {
  kind: string;
  mediaType: "video" | "audio";
  name: string;
  enabledByDefault: boolean;
}

const BUILTINS: BuiltinDef[] = [
  { kind: "omdb", mediaType: "video", name: "OMDb", enabledByDefault: true },
  { kind: "tmdb", mediaType: "video", name: "TMDb", enabledByDefault: false },
  { kind: "musicbrainz", mediaType: "audio", name: "MusicBrainz", enabledByDefault: true },
  { kind: "discogs", mediaType: "audio", name: "Discogs", enabledByDefault: false },
];

/**
 * Idempotent — safe to call on every startup. Preserves existing deploys:
 * an already-set OMDB_API_KEY env var seeds the OMDb row's apiKey once;
 * after that the Settings UI is the source of truth (editing the env var
 * again has no further effect).
 */
export async function seedBuiltinProviders(): Promise<void> {
  for (const b of BUILTINS) {
    const existing = await prisma.metadataProvider.findFirst({ where: { kind: b.kind } });
    if (existing) continue;
    const hasDefault = await prisma.metadataProvider.findFirst({
      where: { mediaType: b.mediaType, isDefault: true },
    });
    await prisma.metadataProvider.create({
      data: {
        kind: b.kind,
        mediaType: b.mediaType,
        name: b.name,
        builtin: true,
        enabled: b.enabledByDefault,
        isDefault: !hasDefault,
        apiKey: b.kind === "omdb" ? (process.env.OMDB_API_KEY ?? null) : null,
      },
    });
  }
}

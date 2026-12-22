import { useEffect, useState } from "react";
import {
  api,
  type CdRipItemParams,
  type CdScanResult,
  type DriveStatus,
  type MusicBrainzRelease,
  type ProviderSearchResult,
} from "../api/client";
import { AlbumMetadataSearch } from "../components/AlbumMetadataSearch";
import { AlbumTextSearch } from "../components/AlbumTextSearch";
import { Icon } from "../components/Icon";
import { ScanStatusPanel } from "../components/ScanStatusPanel";
import { TrackListEditor, type CdTrackSelection } from "../components/TrackListEditor";
import { useDiscScan } from "../hooks/useDiscScan";

interface Props {
  drive: DriveStatus;
  onBatchStarted: (batchId: string) => void;
}

/** Audio CD flow: table of contents, album metadata, track list. Batch progress is shown by RipPage. */
export function CdRipPage({ drive, onBatchStarted }: Props) {
  const discScan = useDiscScan<CdScanResult>("cd", drive, true);
  const scan = discScan.result;

  const [albumArtist, setAlbumArtist] = useState("");
  const [albumTitle, setAlbumTitle] = useState("");
  const [albumYear, setAlbumYear] = useState<number | undefined>(undefined);
  const [trackSelections, setTrackSelections] = useState<CdTrackSelection[]>([]);
  const [startError, setStartError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  // Reset the track list once per analysis result.
  const resultKey = discScan.scan?.status === "done" ? discScan.scan.finishedAt : null;
  useEffect(() => {
    if (!scan) return;
    setTrackSelections(scan.tracks.map((t) => ({ trackNumber: t.number, title: `Piste ${t.number}`, included: true })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resultKey]);

  function handleAlbumPick(release: MusicBrainzRelease) {
    setAlbumArtist(release.artist);
    setAlbumTitle(release.title);
    setAlbumYear(release.year ?? undefined);
    setTrackSelections((selections) =>
      selections.map((s) => {
        const match = release.tracks.find((t) => t.number === s.trackNumber);
        return match ? { ...s, title: match.title } : s;
      })
    );
  }

  function handleTextSearchPick(r: ProviderSearchResult) {
    setAlbumArtist(r.subtitle ?? "");
    setAlbumTitle(r.title);
    setAlbumYear(r.year ? Number(r.year) : undefined);
  }

  async function handleStart() {
    if (!scan) return;
    setStartError(null);
    setStarting(true);
    try {
      const items: CdRipItemParams[] = trackSelections
        .filter((t) => t.included)
        .map((t) => ({
          type: "cd",
          discid: scan.discId,
          albumArtist: albumArtist || "Artiste inconnu",
          name: albumTitle || "Album sans titre",
          year: albumYear,
          trackNumber: t.trackNumber,
          trackTitle: t.title,
        }));

      const { batchId } = await api.startBatch(items);
      onBatchStarted(batchId);
    } catch (err) {
      setStartError((err as Error).message);
    } finally {
      setStarting(false);
    }
  }

  const canStart = !starting && trackSelections.some((t) => t.included) && albumTitle.trim().length > 0;
  const driveFree = drive.present && drive.activity === "idle";

  return (
    <>
      <ScanStatusPanel
        scan={discScan.scan}
        requestError={discScan.requestError}
        canStart={driveFree}
        startLabel="Analyser le CD"
        onStart={(force) => void discScan.start(force)}
        onCancel={() => void discScan.cancel()}
      />

      {scan && (
        <section className="card" aria-label="Paramètres du rip">
          <div className="form-section">
            <h2 className="form-section-title">
              <span className="step-number">1</span> Identifier l'album
            </h2>
            <AlbumMetadataSearch discId={scan.discId} onPick={handleAlbumPick} />
            <AlbumTextSearch onPick={handleTextSearchPick} />
          </div>

          <div className="form-section">
            <h2 className="form-section-title">
              <span className="step-number">2</span> Album
            </h2>
            <div className="form-columns">
              <label className="field">
                <span className="field-label">Artiste</span>
                <input
                  type="text"
                  value={albumArtist}
                  placeholder="Artiste inconnu"
                  onChange={(e) => setAlbumArtist(e.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Album</span>
                <input
                  type="text"
                  value={albumTitle}
                  placeholder="Obligatoire"
                  onChange={(e) => setAlbumTitle(e.target.value)}
                />
              </label>
            </div>
            <label className="field">
              <span className="field-label">Année</span>
              <input
                type="number"
                className="input-narrow"
                value={albumYear ?? ""}
                onChange={(e) => setAlbumYear(e.target.value ? Number(e.target.value) : undefined)}
              />
            </label>
          </div>

          <div className="form-section">
            <h2 className="form-section-title">
              <span className="step-number">3</span> Pistes
            </h2>
            <TrackListEditor tracks={scan.tracks} selection={trackSelections} onChange={setTrackSelections} />
          </div>

          {startError && (
            <div className="callout callout--danger" role="alert" style={{ marginBottom: 16 }}>
              <Icon name="alert" />
              <div className="callout-body">{startError}</div>
            </div>
          )}

          <div className="form-actions">
            <span className="summary">
              {albumTitle.trim().length === 0
                ? "Indique au moins le nom de l'album."
                : `${albumArtist.trim() || "Artiste inconnu"} — ${albumTitle.trim()}`}
            </span>
            <button type="button" className="btn btn-primary btn-lg" onClick={handleStart} disabled={!canStart}>
              <Icon name="play" />
              {starting
                ? "Démarrage…"
                : `Lancer le rip (${trackSelections.filter((t) => t.included).length} piste${
                    trackSelections.filter((t) => t.included).length > 1 ? "s" : ""
                  })`}
            </button>
          </div>
        </section>
      )}
    </>
  );
}

import { useEffect, useState } from "react";
import { api, type DriveStatus, type Encoder, type RipItemParams, type ScanResult } from "../api/client";
import { Icon } from "../components/Icon";
import { MetadataSearch } from "../components/MetadataSearch";
import { MultiTitleSelector, type EpisodeSelection } from "../components/MultiTitleSelector";
import { QualitySlider } from "../components/QualitySlider";
import { ScanStatusPanel } from "../components/ScanStatusPanel";
import { TitleSelector } from "../components/TitleSelector";
import { TrackSelector } from "../components/TrackSelector";
import { useDiscScan } from "../hooks/useDiscScan";

type DvdMediaType = "film" | "serie";

interface Props {
  drive: DriveStatus;
  onBatchStarted: (batchId: string) => void;
}

/** DVD flow: analysis of the disc, then the rip form. Batch progress is shown by RipPage. */
export function DvdRipPage({ drive, onBatchStarted }: Props) {
  // Only real video DVDs are analysed automatically; an unrecognised disc can
  // still be analysed by hand.
  const discScan = useDiscScan<ScanResult>("dvd", drive, drive.kind === "dvd");
  const scan = discScan.result;

  const [titleIndex, setTitleIndex] = useState(1);
  const [type, setType] = useState<DvdMediaType>("film");
  const [name, setName] = useState("");
  const [year, setYear] = useState<number | undefined>(undefined);
  const [season, setSeason] = useState(1);
  const [episodeSelection, setEpisodeSelection] = useState<EpisodeSelection[]>([]);
  const [audioIds, setAudioIds] = useState<number[]>([]);
  const [subtitleIds, setSubtitleIds] = useState<number[]>([]);
  const [quality, setQuality] = useState(60);
  const [encoder, setEncoder] = useState<Encoder>("x264");
  const [startError, setStartError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  // Pre-fill the title/track choices once per analysis result.
  const resultKey = discScan.scan?.status === "done" ? discScan.scan.finishedAt : null;
  useEffect(() => {
    if (!scan) return;
    setTitleIndex(scan.mainFeatureIndex);
    const mainTitle = scan.titles.find((t) => t.index === scan.mainFeatureIndex);
    setAudioIds(mainTitle?.audioTracks.map((t) => t.id) ?? []);
    setSubtitleIds([]);
    setEpisodeSelection([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resultKey]);

  async function handleStart() {
    setStartError(null);
    setStarting(true);
    try {
      const items: RipItemParams[] =
        type === "film"
          ? [
              {
                titleIndex,
                type,
                name: name || "Sans titre",
                year,
                audioTrackIds: audioIds,
                subtitleTrackIds: subtitleIds,
                encoder,
                quality,
              },
            ]
          : episodeSelection.map((sel) => ({
              titleIndex: sel.titleIndex,
              type,
              name: name || "Sans titre",
              season,
              episode: sel.episode,
              audioTrackIds: audioIds,
              subtitleTrackIds: subtitleIds,
              encoder,
              quality,
            }));

      const { batchId } = await api.startBatch(items);
      onBatchStarted(batchId);
    } catch (err) {
      setStartError((err as Error).message);
    } finally {
      setStarting(false);
    }
  }

  const currentTitle = scan?.titles.find((t) => t.index === titleIndex);
  const trackSourceTitle =
    type === "film"
      ? currentTitle
      : (scan?.titles.find((t) => t.index === episodeSelection[0]?.titleIndex) ?? currentTitle);
  const canStart =
    !starting && (type === "film" ? audioIds.length > 0 : episodeSelection.length > 0 && audioIds.length > 0);
  const driveFree = drive.present && drive.activity === "idle";

  return (
    <>
      <ScanStatusPanel
        scan={discScan.scan}
        requestError={discScan.requestError}
        canStart={driveFree}
        startLabel={drive.kind === "dvd" ? "Analyser le disque" : "Analyser quand même ce disque"}
        onStart={(force) => void discScan.start(force)}
        onCancel={() => void discScan.cancel()}
      />

      {scan && (
        <section className="card" aria-label="Paramètres du rip">
          <div className="form-section">
            <h2 className="form-section-title">
              <span className="step-number">1</span> Contenu du disque
            </h2>
            <div className="field" role="group" aria-labelledby="dvd-type-label">
              <span className="field-label" id="dvd-type-label">
                Type
              </span>
              <div className="segmented">
                <button type="button" aria-pressed={type === "film"} onClick={() => setType("film")}>
                  <Icon name="film" />
                  Film
                </button>
                <button type="button" aria-pressed={type === "serie"} onClick={() => setType("serie")}>
                  <Icon name="tv" />
                  Série
                </button>
              </div>
            </div>

            <MetadataSearch type={type} name={name} year={year} onChange={(n, y) => { setName(n); setYear(y); }} />
          </div>

          <div className="form-section">
            <h2 className="form-section-title">
              <span className="step-number">2</span> {type === "film" ? "Titre à ripper" : "Épisodes"}
            </h2>
            {type === "film" && currentTitle && (
              <TitleSelector titles={scan.titles} selectedIndex={titleIndex} onChange={setTitleIndex} />
            )}

            {type === "serie" && (
              <>
                <label className="field">
                  <span className="field-label">Saison</span>
                  <input
                    type="number"
                    className="input-narrow"
                    min={1}
                    value={season}
                    onChange={(e) => setSeason(Number(e.target.value))}
                  />
                </label>
                <MultiTitleSelector titles={scan.titles} selection={episodeSelection} onChange={setEpisodeSelection} />
              </>
            )}
          </div>

          {trackSourceTitle && (
            <div className="form-section">
              <h2 className="form-section-title">
                <span className="step-number">3</span> Audio et sous-titres
              </h2>
              {type === "serie" && <p className="field-hint">Ce choix s'applique à tous les épisodes cochés.</p>}
              <div className="form-columns">
                <TrackSelector
                  label="Pistes audio"
                  tracks={trackSourceTitle.audioTracks}
                  selectedIds={audioIds}
                  onChange={setAudioIds}
                />
                <TrackSelector
                  label="Sous-titres"
                  tracks={trackSourceTitle.subtitleTracks}
                  selectedIds={subtitleIds}
                  onChange={setSubtitleIds}
                />
              </div>
            </div>
          )}

          <div className="form-section">
            <h2 className="form-section-title">
              <span className="step-number">{trackSourceTitle ? 4 : 3}</span> Encodage
            </h2>
            <QualitySlider
              quality={quality}
              onQualityChange={setQuality}
              encoder={encoder}
              onEncoderChange={setEncoder}
            />
          </div>

          {startError && (
            <div className="callout callout--danger" role="alert" style={{ marginBottom: 16 }}>
              <Icon name="alert" />
              <div className="callout-body">{startError}</div>
            </div>
          )}

          <div className="form-actions">
            <span className="summary">
              {type === "serie"
                ? episodeSelection.length === 0
                  ? "Coche au moins un épisode."
                  : `Saison ${season} · ${episodeSelection.length} épisode${episodeSelection.length > 1 ? "s" : ""}`
                : audioIds.length === 0
                  ? "Choisis au moins une piste audio."
                  : name.trim()
                    ? `${name.trim()}${year ? ` (${year})` : ""}`
                    : "Sans titre : pense à indiquer le nom du film."}
            </span>
            <button type="button" className="btn btn-primary btn-lg" onClick={handleStart} disabled={!canStart}>
              <Icon name="play" />
              {starting
                ? "Démarrage…"
                : type === "serie" && episodeSelection.length > 1
                  ? `Lancer le rip (${episodeSelection.length} épisodes)`
                  : "Lancer le rip"}
            </button>
          </div>
        </section>
      )}
    </>
  );
}

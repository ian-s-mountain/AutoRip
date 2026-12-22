import type { CdTrack } from "../api/client";
import { formatTrackLength } from "../format";

export interface CdTrackSelection {
  trackNumber: number;
  title: string;
  included: boolean;
}

interface Props {
  tracks: CdTrack[];
  selection: CdTrackSelection[];
  onChange: (selection: CdTrackSelection[]) => void;
}

export function TrackListEditor({ tracks, selection, onChange }: Props) {
  function toggle(trackNumber: number) {
    onChange(
      selection.map((s) => (s.trackNumber === trackNumber ? { ...s, included: !s.included } : s))
    );
  }

  function setTitle(trackNumber: number, title: string) {
    onChange(selection.map((s) => (s.trackNumber === trackNumber ? { ...s, title } : s)));
  }

  const includedCount = selection.filter((s) => s.included).length;

  return (
    <div className="field">
      <span className="field-label">
        Pistes du CD{" "}
        <span className="count">
          · {includedCount}/{selection.length} cochée{includedCount > 1 ? "s" : ""}
        </span>
      </span>
      <span className="field-hint">Les titres sont modifiables ; ils servent de nom de fichier.</span>
      <div className="check-list">
        {tracks.map((t) => {
          const sel = selection.find((s) => s.trackNumber === t.number);
          if (!sel) return null;
          return (
            <label key={t.number} className={`check-row${sel.included ? " is-selected" : ""}`}>
              <input
                type="checkbox"
                checked={sel.included}
                aria-label={`Inclure la piste ${t.number}`}
                onChange={() => toggle(t.number)}
              />
              <span className="track-number">{t.number}</span>
              <span className="inline-input track-title-input" onClick={(e) => e.preventDefault()}>
                <input
                  type="text"
                  value={sel.title}
                  aria-label={`Titre de la piste ${t.number}`}
                  onChange={(e) => setTitle(t.number, e.target.value)}
                />
              </span>
              <span className="check-row-aside">{formatTrackLength(t.durationSeconds)}</span>
            </label>
          );
        })}
      </div>
    </div>
  );
}

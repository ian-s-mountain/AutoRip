import type { TitleInfo } from "../api/client";
import { formatDuration } from "../format";

export interface EpisodeSelection {
  titleIndex: number;
  episode: number;
}

interface Props {
  titles: TitleInfo[];
  selection: EpisodeSelection[];
  onChange: (selection: EpisodeSelection[]) => void;
}

export function MultiTitleSelector({ titles, selection, onChange }: Props) {
  function toggle(titleIndex: number) {
    const existing = selection.find((s) => s.titleIndex === titleIndex);
    if (existing) {
      onChange(selection.filter((s) => s.titleIndex !== titleIndex));
    } else {
      const nextEpisode = selection.length > 0 ? Math.max(...selection.map((s) => s.episode)) + 1 : 1;
      onChange([...selection, { titleIndex, episode: nextEpisode }].sort((a, b) => a.titleIndex - b.titleIndex));
    }
  }

  function setEpisode(titleIndex: number, episode: number) {
    onChange(selection.map((s) => (s.titleIndex === titleIndex ? { ...s, episode } : s)));
  }

  return (
    <div className="field">
      <span className="field-label">
        Titres à ripper <span className="count">· {selection.length} coché{selection.length > 1 ? "s" : ""}</span>
      </span>
      <span className="field-hint">Coche chaque épisode et vérifie son numéro.</span>
      <div className="check-list">
        {titles.map((t) => {
          const sel = selection.find((s) => s.titleIndex === t.index);
          return (
            <label key={t.index} className={`check-row${sel ? " is-selected" : ""}`}>
              <input type="checkbox" checked={!!sel} onChange={() => toggle(t.index)} />
              <span className="check-row-main">
                <span className="check-row-title">Titre {t.index}</span>
                <span className="check-row-sub">{formatDuration(t.durationSeconds)}</span>
              </span>
              {sel && (
                <span className="inline-input" onClick={(e) => e.preventDefault()}>
                  Épisode
                  <input
                    type="number"
                    min={1}
                    value={sel.episode}
                    aria-label={`Numéro d'épisode du titre ${t.index}`}
                    onChange={(e) => setEpisode(t.index, Number(e.target.value))}
                  />
                </span>
              )}
            </label>
          );
        })}
      </div>
    </div>
  );
}

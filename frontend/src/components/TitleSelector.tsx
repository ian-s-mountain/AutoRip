import type { TitleInfo } from "../api/client";
import { formatDuration, plural } from "../format";

interface Props {
  titles: TitleInfo[];
  selectedIndex: number;
  onChange: (index: number) => void;
}

export function TitleSelector({ titles, selectedIndex, onChange }: Props) {
  return (
    <label className="field">
      <span className="field-label">Titre du DVD</span>
      <select value={selectedIndex} onChange={(e) => onChange(Number(e.target.value))}>
        {titles.map((t) => (
          <option key={t.index} value={t.index}>
            Titre {t.index} · {formatDuration(t.durationSeconds)} · {plural(t.audioTracks.length, "piste audio", "pistes audio")} ·{" "}
            {plural(t.subtitleTracks.length, "sous-titre", "sous-titres")}
          </option>
        ))}
      </select>
      <span className="field-hint">Le film principal est présélectionné.</span>
    </label>
  );
}

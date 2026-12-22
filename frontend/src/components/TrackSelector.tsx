import type { TrackInfo } from "../api/client";

interface Props {
  label: string;
  tracks: TrackInfo[];
  selectedIds: number[];
  onChange: (ids: number[]) => void;
}

export function TrackSelector({ label, tracks, selectedIds, onChange }: Props) {
  function toggle(id: number) {
    if (selectedIds.includes(id)) onChange(selectedIds.filter((x) => x !== id));
    else onChange([...selectedIds, id]);
  }

  if (tracks.length === 0) {
    return (
      <div className="field">
        <span className="field-label">{label}</span>
        <p className="muted">Aucune piste sur ce titre.</p>
      </div>
    );
  }

  return (
    <div className="field" role="group" aria-label={label}>
      <span className="field-label">
        {label}{" "}
        <span className="count">
          · {selectedIds.filter((id) => tracks.some((t) => t.id === id)).length}/{tracks.length}
        </span>
      </span>
      <div className="check-list">
        {tracks.map((t) => {
          const checked = selectedIds.includes(t.id);
          return (
            <label key={t.id} className={`check-row${checked ? " is-selected" : ""}`}>
              <input type="checkbox" checked={checked} onChange={() => toggle(t.id)} />
              <span className="check-row-main">
                <span className="check-row-title">{t.language}</span>
              </span>
              <span className="check-row-aside">{t.codec}</span>
            </label>
          );
        })}
      </div>
    </div>
  );
}

import type { Encoder } from "../api/client";

interface Props {
  quality: number;
  onQualityChange: (q: number) => void;
  encoder: Encoder;
  onEncoderChange: (e: Encoder) => void;
}

function qualityLabel(q: number): string {
  if (q < 30) return "Compact : fichier plus petit";
  if (q < 70) return "Équilibré";
  return "Qualité maximale : fichier plus gros";
}

const ENCODERS: { id: Encoder; title: string; desc: string; badge?: { text: string; tone: string } }[] = [
  {
    id: "x264",
    title: "H.264 (x264)",
    desc: "Rapide et fiable sur tous les processeurs.",
    badge: { text: "Recommandé", tone: "badge--success" },
  },
  {
    id: "x265",
    title: "H.265 (x265)",
    desc: "Fichiers plus petits, encodage nettement plus lent.",
  },
  {
    id: "qsv_h264",
    title: "QuickSync H.264",
    desc: "Accélération matérielle Intel, si le processeur la permet.",
    badge: { text: "Selon le processeur", tone: "badge--warning" },
  },
];

export function QualitySlider({ quality, onQualityChange, encoder, onEncoderChange }: Props) {
  return (
    <>
      <div className="field">
        <label className="field-label" htmlFor="quality-range">
          Qualité et taille du fichier · <span className="range-value">{qualityLabel(quality)}</span>
        </label>
        <input
          id="quality-range"
          type="range"
          min={0}
          max={100}
          value={quality}
          aria-valuetext={`${quality} sur 100, ${qualityLabel(quality)}`}
          onChange={(e) => onQualityChange(Number(e.target.value))}
        />
        <div className="range-labels" aria-hidden="true">
          <span>Plus petit</span>
          <span>Meilleure qualité</span>
        </div>
      </div>

      <div className="field" role="radiogroup" aria-labelledby="encoder-label">
        <span className="field-label" id="encoder-label">
          Encodeur
        </span>
        <div className="radio-cards">
          {ENCODERS.map((e) => (
            <label key={e.id} className="radio-card">
              <input type="radio" name="encoder" checked={encoder === e.id} onChange={() => onEncoderChange(e.id)} />
              <span>
                <span className="radio-card-title">
                  {e.title}
                  {e.badge && <span className={`badge ${e.badge.tone}`}>{e.badge.text}</span>}
                </span>
                <span className="radio-card-desc">{e.desc}</span>
              </span>
            </label>
          ))}
        </div>
      </div>
    </>
  );
}

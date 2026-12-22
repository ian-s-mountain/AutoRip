/** Display formatting shared by the components (French conventions). */

/** "1 h 32", "48 min", "35 s" — for durations of disc titles and remaining times. */
export function formatDuration(raw: number | null | undefined): string {
  if (raw == null || !Number.isFinite(raw)) return "";
  const seconds = Math.max(0, Math.round(raw));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h} h ${String(m).padStart(2, "0")}`;
  if (m > 0) return `${m} min${m < 10 ? ` ${String(s).padStart(2, "0")} s` : ""}`;
  return `${s} s`;
}

/** Chronometer style "4:07" or "1:02:45", for elapsed times that tick every second. */
export function formatClock(raw: number | null | undefined): string {
  if (raw == null || !Number.isFinite(raw)) return "";
  const seconds = Math.max(0, Math.round(raw));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** Track length "3:42". */
export function formatTrackLength(raw: number): string {
  const seconds = Math.max(0, Math.round(raw));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** Remaining time of a rip: "1 h 12 restantes", "8 min 05 s restantes". */
export function formatRemaining(raw: number | null | undefined): string {
  const d = formatDuration(raw);
  return d ? `${d} restantes` : "";
}

/** Expected end time "fin vers 22 h 40", from now + remaining seconds. */
export function formatEndTime(raw: number | null | undefined, now = Date.now()): string {
  if (raw == null || !Number.isFinite(raw) || raw <= 0) return "";
  const end = new Date(now + raw * 1000);
  return `fin vers ${end.getHours()} h ${String(end.getMinutes()).padStart(2, "0")}`;
}

export function plural(n: number, one: string, many: string): string {
  return `${n} ${n > 1 ? many : one}`;
}

/** Last path segment, for long output paths shown in a narrow column. */
export function fileName(path: string): string {
  const parts = path.split(/[\\/]/);
  return parts[parts.length - 1] || path;
}

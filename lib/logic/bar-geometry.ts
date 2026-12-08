// Update 4: one shape per bar. A stacked bar is a single rounded rectangle
// (an SVG clipPath); its segments are plain rects inside it that meet along
// a flat line. Only the bar's outer ends are rounded.

/** Largest corner radius at the 1440×900 design size: 0.375rem. */
export const MAX_RADIUS_REM = 0.375;
/** Any non-zero segment is at least this long, in px. */
export const MIN_SEGMENT_PX = 2;

/** r = min(0.375rem, thickness / 2, length / 2), so short bars never become pills or circles. */
export function barRadius(thickness: number, length: number, maxRadius = MAX_RADIUS_REM * 16): number {
  if (thickness <= 0 || length <= 0) return 0;
  return Math.min(maxRadius, thickness / 2, length / 2);
}

export type SegmentSpan = { index: number; start: number; length: number };

/**
 * Lay segments end to end along a bar of `length` px, in order from the
 * baseline (or the left). Each span starts exactly where the one before it
 * ends. Zero segments draw nothing; a non-zero segment is at least
 * MIN_SEGMENT_PX long, taken from the largest segment so the total stays
 * `length`. A zero total, or a zero length, draws nothing.
 */
export function stackSpans(values: number[], length: number, minPx = MIN_SEGMENT_PX): SegmentSpan[] {
  const total = values.reduce((s, v) => s + Math.max(0, v), 0);
  if (total <= 0 || length <= 0) return [];
  const live = values.map((v, index) => ({ index, v: Math.max(0, v) })).filter((x) => x.v > 0);
  const raw = live.map((x) => (x.v / total) * length);
  // Raise small segments to the minimum and take the difference from the largest one.
  const floor = Math.min(minPx, length / live.length);
  let debt = 0;
  const sized = raw.map((l) => {
    if (l < floor) {
      debt += floor - l;
      return floor;
    }
    return l;
  });
  if (debt > 0) {
    const big = sized.indexOf(Math.max(...sized));
    sized[big] = Math.max(floor, sized[big] - debt);
  }
  const out: SegmentSpan[] = [];
  let at = 0;
  live.forEach((x, i) => {
    out.push({ index: x.index, start: at, length: sized[i] });
    at += sized[i];
  });
  return out;
}

/** The bar's own length on a scale: value / max of the available length, with a 2px floor for non-zero values. */
export function barLength(value: number, max: number, available: number, minPx = MIN_SEGMENT_PX): number {
  if (value <= 0 || max <= 0 || available <= 0) return 0;
  return Math.min(available, Math.max(minPx, (value / max) * available));
}

/** A round step: 1, 2, 2.5, 3, 4 or 5 × 10^k, at least `raw`. */
export function niceStep(raw: number): number {
  if (raw <= 0) return 1;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const f = raw / pow;
  const nice = [1, 2, 2.5, 3, 4, 5, 10].find((n) => f <= n + 1e-9) ?? 10;
  return nice * pow;
}

/** Three gridline values at round numbers, the top one at or above `max`: e.g. 0 · 50k · 100k. */
export function gridlines(max: number, count = 3): number[] {
  const step = niceStep(Math.max(max, 1) / (count - 1));
  return Array.from({ length: count }, (_, i) => i * step);
}

/** Compact currency without cents: $182.4k, $1.08M, $50k, $0. */
export function compactMoney(v: number): string {
  const abs = Math.abs(v);
  const sign = v < 0 ? "−" : "";
  const trim = (s: string) => s.replace(/\.0+$/, "").replace(/(\.\d*[1-9])0+$/, "$1");
  if (abs >= 1_000_000) return `${sign}$${trim((abs / 1_000_000).toFixed(2))}M`;
  if (abs >= 1_000) return `${sign}$${trim((abs / 1_000).toFixed(1))}k`;
  return `${sign}$${Math.round(abs)}`;
}

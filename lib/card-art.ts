import type { Department } from "@/lib/types";
import { mulberry32 } from "@/lib/seed/rng";

// The Atmos card is colored by what it is spent on, the way Apple Card is.
// Each USALI department with spend adds soft blooms of its color; the size of
// each follows its share. Department colors are Apple system hues and are
// used only for card spend (the face, its legend and Card › Analytics).

export const DEPT_COLOR: Record<Department, string> = {
  fnb: "#FF9500",
  rooms: "#32ADE6",
  pom: "#007AFF",
  its: "#AF52DE",
  sm: "#FF2D55",
  ag: "#FFCC00",
  utilities: "#34C759",
  capex: "#5856D6",
  nonop: "#8E8E93",
};

/** CSS custom property for a department's color (defined in globals.css). */
export const deptVar = (d: Department) => `var(--dept-${d})`;

export type DeptShare = { dept: Department; amount: number; share: number };

/** The color field: a cols × rows grid of cells, each painted one department's color (row-major). */
export type ColorField = { cols: number; rows: number; cells: Department[] };

export const FIELD_COLS = 8;
export const FIELD_ROWS = 5;
const GOLDEN_ANGLE = 137.508;

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Departments with spend, largest first, with each one's share of the total. */
export function deptShares(spend: Partial<Record<Department, number>>): DeptShare[] {
  const entries = (Object.entries(spend) as [Department, number][]).filter(([, v]) => v > 0);
  const total = entries.reduce((s, [, v]) => s + v, 0);
  return entries.map(([dept, amount]) => ({ dept, amount, share: total > 0 ? amount / total : 0 })).sort((a, b) => b.amount - a.amount || a.dept.localeCompare(b.dept));
}

/** Cells per department: proportional to share (largest remainder), at least one for every department with spend. */
export function cellCounts(shares: DeptShare[], total: number): number[] {
  const raw = shares.map((s) => s.share * total);
  const counts = raw.map(Math.floor);
  let left = total - counts.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, i] of order) {
    if (left <= 0) break;
    counts[i]++;
    left--;
  }
  // Every department stays visible: a missing one borrows a cell from the
  // department rounded up the most, so every count stays within one cell of its share.
  for (let i = 0; i < counts.length; i++) {
    if (counts[i] > 0) continue;
    let donor = -1;
    for (let j = 0; j < counts.length; j++) if (counts[j] > 1 && (donor === -1 || counts[j] - raw[j] > counts[donor] - raw[donor])) donor = j;
    if (donor === -1) break;
    counts[donor]--;
    counts[i] = 1;
  }
  return counts;
}

/**
 * The card's color field. Each department with spend owns a number of cells
 * proportional to its share of spend, so the color on the face matches the
 * mix. Cells cluster around a seed per department: the largest share near the
 * middle, the others spread around it by the golden angle, so each reads as
 * one soft patch. Seeds come from the card id: deterministic and SSR-safe.
 */
export function cardColorField(cardId: string, spend: Partial<Record<Department, number>>, cols = FIELD_COLS, rows = FIELD_ROWS): ColorField | null {
  const shares = deptShares(spend);
  if (shares.length === 0) return null;
  const total = cols * rows;
  const counts = cellCounts(shares, total);
  const rng = mulberry32(hashString(cardId));
  const start = rng() * 360;
  // Seeds in card space (x across 0..1.586, y down 0..1).
  const seeds = shares.map((_, i) => {
    if (i === 0) return { x: 0.793 + (rng() - 0.5) * 0.3, y: 0.5 + (rng() - 0.5) * 0.2 };
    const a = ((start + i * GOLDEN_ANGLE) * Math.PI) / 180;
    return { x: 0.793 + Math.cos(a) * 0.62, y: 0.5 + Math.sin(a) * 0.4 };
  });
  const centers = Array.from({ length: total }, (_, c) => ({ x: ((c % cols) + 0.5) * (1.586 / cols), y: (Math.floor(c / cols) + 0.5) / rows }));
  // Greedy capacity assignment: nearest (cell, department) pairs first. Smaller
  // departments choose first at equal distance so their patches stay whole.
  const pairs: { c: number; d: number; dist: number }[] = [];
  centers.forEach((p, c) => seeds.forEach((s, d) => pairs.push({ c, d, dist: Math.hypot(p.x - s.x, p.y - s.y) * (1 + d * 0.0001) })));
  pairs.sort((a, b) => a.dist - b.dist || b.d - a.d);
  const owner: number[] = Array(total).fill(-1);
  const left = [...counts];
  for (const { c, d } of pairs) {
    if (owner[c] !== -1 || left[d] === 0) continue;
    owner[c] = d;
    left[d]--;
  }
  return { cols, rows, cells: owner.map((d) => shares[d].dept) };
}

/**
 * The field as one element's background, with a one-cell border copied from
 * the edge cells so the blur never fades to white at the card's edges. Place
 * the element with `fieldInset(field)` so that border sits just outside the
 * face and the visible area is exactly the cols × rows grid.
 */
export function fieldBackground(field: ColorField | null): string {
  if (!field) return "";
  const { cols, rows, cells } = field;
  const C = cols + 2;
  const R = rows + 2;
  const w = 100 / C + 0.6;
  const h = 100 / R + 0.6;
  const layers: string[] = [];
  for (let r = 0; r < R; r++) {
    for (let c = 0; c < C; c++) {
      const src = cells[Math.min(rows - 1, Math.max(0, r - 1)) * cols + Math.min(cols - 1, Math.max(0, c - 1))];
      const color = DEPT_COLOR[src];
      layers.push(`linear-gradient(${color}, ${color}) ${((c / (C - 1)) * 100).toFixed(2)}% ${((r / (R - 1)) * 100).toFixed(2)}% / ${w.toFixed(2)}% ${h.toFixed(2)}% no-repeat`);
    }
  }
  return layers.join(", ");
}

/** Position of the field element relative to the face: one cell outside on every side. */
export function fieldInset(field: Pick<ColorField, "cols" | "rows"> = { cols: FIELD_COLS, rows: FIELD_ROWS }): { left: string; right: string; top: string; bottom: string } {
  const x = `${-100 / field.cols}%`;
  const y = `${-100 / field.rows}%`;
  return { left: x, right: x, top: y, bottom: y };
}

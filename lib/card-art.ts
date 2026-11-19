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

export type Bloom = { dept: Department; color: string; x: number; y: number; size: number };

export type DeptShare = { dept: Department; amount: number; share: number };

const GOLDEN_ANGLE = 137.508;
const MIN_SIZE = 30;
const SECOND_BLOOM_SHARE = 0.45;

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

/**
 * Where the blooms go. The largest share sits near the middle; the rest sit
 * around the edges, spread by the golden angle so neighbors don't merge. Every
 * department keeps a minimum size, and shares above ~45% get a second bloom.
 * Positions are seeded from the card id: deterministic and SSR-safe.
 * x, y and size are percentages of the card's width.
 */
export function cardBlooms(cardId: string, spend: Partial<Record<Department, number>>): Bloom[] {
  const shares = deptShares(spend);
  const rng = mulberry32(hashString(cardId));
  const start = rng() * 360;
  const blooms: Bloom[] = [];
  shares.forEach((s, i) => {
    const color = DEPT_COLOR[s.dept];
    const size = Math.max(MIN_SIZE, 34 + s.share * 90);
    if (i === 0) {
      blooms.push({ dept: s.dept, color, x: 50 + (rng() - 0.5) * 16, y: 52 + (rng() - 0.5) * 18, size: Math.max(size, 62) });
    } else {
      const angle = ((start + i * GOLDEN_ANGLE) * Math.PI) / 180;
      const reach = 34 + rng() * 10;
      blooms.push({ dept: s.dept, color, x: 50 + Math.cos(angle) * reach, y: 50 + Math.sin(angle) * reach * 0.9, size });
    }
    if (s.share > SECOND_BLOOM_SHARE) {
      const angle = ((start + 180 + i * GOLDEN_ANGLE) * Math.PI) / 180;
      blooms.push({ dept: s.dept, color, x: 50 + Math.cos(angle) * 30, y: 50 + Math.sin(angle) * 26, size: size * 0.72 });
    }
  });
  return blooms;
}

/** The blooms as layered radial gradients (largest last, so it sits underneath). Card ratio 1.586:1. */
export function bloomBackground(blooms: Bloom[]): string {
  return [...blooms]
    .reverse()
    .map((b) => `radial-gradient(${b.size}% ${(b.size * 1.586).toFixed(1)}% at ${b.x.toFixed(1)}% ${b.y.toFixed(1)}%, ${b.color}e6 0%, ${b.color}8c 38%, ${b.color}00 72%)`)
    .join(", ");
}

// Diverse Apple-style category palette — for multi-category charts with no
// positive/negative narrative (5+ categories, each its own distinct hue)
// and the Home page pattern-card icons. Values are CSS var() references so
// they track the live theme (dark/light) without needing a React
// re-render — the browser resolves them same as any other CSS custom
// property, including on `data-theme` toggle.
export const CATEGORY_PALETTE = [
  "var(--color-cat-blue)",
  "var(--color-cat-orange)",
  "var(--color-cat-green)",
  "var(--color-cat-purple)",
  "var(--color-cat-red)",
  "var(--color-cat-teal)",
  "var(--color-cat-pink)",
  "var(--color-cat-indigo)",
  "var(--color-cat-yellow)",
] as const;

export function categoryColorAt(index: number): string {
  return CATEGORY_PALETTE[index % CATEGORY_PALETTE.length];
}

/** Maps a normalized position [0, 1] to a color along a continuous
 * red → orange → yellow → green gradient — for distributions of a single
 * ordinal variable where one end is unambiguously "better" (utilization,
 * tenure, credit-score band, DPD aging). `direction` describes which way
 * `t` should read: "worse-to-better" means t=0 is red and t=1 is green;
 * "better-to-worse" flips that. */
export function gradientAt(t: number, direction: "worse-to-better" | "better-to-worse" = "worse-to-better"): string {
  const clamped = Math.max(0, Math.min(1, direction === "worse-to-better" ? t : 1 - t));
  // red (10) -> orange (30) -> yellow-green (75) -> deep green (140)
  const hue = clamped < 0.5 ? 10 + clamped * 2 * 65 : 75 + (clamped - 0.5) * 2 * 65;
  // Stays high (72-82%) across the range rather than flattening out.
  const saturation = 72 + Math.sin(clamped * Math.PI) * 10;
  // Drops from 50% at the red end to 38% at the green end, so the "good"
  // end reads as a deep saturated green instead of a pale washed-out one.
  const lightness = 50 - clamped * 12;
  return `hsl(${hue}, ${saturation}%, ${lightness}%)`;
}

/** Returns the fill for the ith of n buckets along the gradient — the
 * shared entry point for discrete ordinal distributions (utilization
 * bands, tenure bands) so every caller divides by n-1 consistently. */
export function gradientBucket(index: number, count: number, direction: "worse-to-better" | "better-to-worse" = "worse-to-better"): string {
  if (count <= 1) return gradientAt(0, direction);
  return gradientAt(index / (count - 1), direction);
}

// Property-tier brand colors — same value in both themes. Matches the
// taxonomy avatar colors in lib/seed/portfolio-taxonomy.ts.
export const TIER_COLORS: Record<string, string> = {
  prestige: "var(--color-tier-prestige)",
  select: "var(--color-tier-select)",
  urban: "var(--color-tier-urban)",
  group: "var(--color-tier-group)",
};

export function tierColor(tier: string): string {
  return TIER_COLORS[tier.toLowerCase()] ?? "var(--color-text-primary)";
}

// Series palette. 1–3 series use ink, orange, lavender; 4+ continue with muted
// sage, sand, slate, rose and stone. No gradients in charts. Values are CSS var()
// references so they resolve against the tokens in globals.css.
export const SERIES_PALETTE = [
  "var(--color-text-primary)",
  "var(--color-accent)",
  "var(--color-lavender)",
  "var(--color-series-sage)",
  "var(--color-series-sand)",
  "var(--color-series-slate)",
  "var(--color-series-rose)",
  "var(--color-series-stone)",
] as const;

/** Kept for existing callers: the series palette. */
export const CATEGORY_PALETTE = SERIES_PALETTE;

export function categoryColorAt(index: number): string {
  return SERIES_PALETTE[index % SERIES_PALETTE.length];
}

/** Color meaning, shared by charts, pills and dots. */
export const MEANING = {
  actual: "var(--color-text-primary)",
  current: "var(--color-accent)",
  attention: "var(--color-accent)",
  scheduled: "var(--color-lavender)",
  matched: "var(--color-positive)",
  empty: "var(--color-track)",
  negative: "var(--color-negative)",
} as const;

// Property-tier colors, for avatars only.
export const TIER_COLORS: Record<string, string> = {
  prestige: "var(--color-tier-prestige)",
  select: "var(--color-tier-select)",
  urban: "var(--color-tier-urban)",
  group: "var(--color-tier-group)",
};

export function tierColor(tier: string): string {
  return TIER_COLORS[tier.toLowerCase()] ?? "var(--color-text-primary)";
}

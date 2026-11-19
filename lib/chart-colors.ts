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

// ---------- The Atmos progress gradient ----------
// Progress keeps Atmos's red → amber → green gradient (not the ink/orange/grey
// of non-progress charts). Three readings, one function:
// - use of a limit: green when empty → amber at half → red at full (usage-bar.tsx)
// - completion: red/amber when little is done → green when complete
// - deadlines and aging: green not due → yellow due this week → orange 1–30
//   days past → red 31+ days past

/** Maps a normalized position [0, 1] to a color along a continuous
 * red → orange → yellow → green gradient. "worse-to-better" means t=0 is red
 * and t=1 is green; "better-to-worse" flips that. */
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

/** The fill for the ith of n buckets along the gradient. */
export function gradientBucket(index: number, count: number, direction: "worse-to-better" | "better-to-worse" = "worse-to-better"): string {
  if (count <= 1) return gradientAt(0, direction);
  return gradientAt(index / (count - 1), direction);
}

/** Completion: share done in [0, 1] → red/amber early, green when complete. */
export function completionColor(done: number): string {
  return gradientAt(done, "worse-to-better");
}

/** Positions on the urgency scale ("better-to-worse"): green, yellow, orange, red. */
export const URGENCY = { notDue: 0, dueThisWeek: 0.65, overdue: 0.85, longOverdue: 1 } as const;
export type Urgency = keyof typeof URGENCY;

/** Deadlines and aging: green not due, yellow due this week, orange 1–30 days past, red 31+ days past. */
export function urgencyColor(level: Urgency | number): string {
  return gradientAt(typeof level === "number" ? level : URGENCY[level], "better-to-worse");
}

/** The urgency of a due date against today, in whole days until it is due (negative = past due). */
export function urgencyFor(daysUntilDue: number): Urgency {
  if (daysUntilDue < -30) return "longOverdue";
  if (daysUntilDue < 0) return "overdue";
  if (daysUntilDue <= 7) return "dueThisWeek";
  return "notDue";
}

/**
 * Payment timing against a vendor's terms, on the urgency scale: green well
 * within terms, warming to yellow as it nears the terms, orange 1–30 days
 * late, red 31+ days late.
 */
export function paymentTimingColor(days: number, termsDays: number): string {
  if (days <= termsDays) return urgencyColor(termsDays > 0 ? Math.max(0, days / termsDays) * URGENCY.dueThisWeek : 0);
  const late = days - termsDays;
  return urgencyColor(late > 30 ? "longOverdue" : URGENCY.dueThisWeek + (URGENCY.overdue - URGENCY.dueThisWeek) * Math.min(1, late / 30));
}

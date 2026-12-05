"use client";

import { useSyncExternalStore } from "react";

// Recharts can't read Tailwind classes, so colors have to be resolved strings.
// This reads the CSS custom properties from globals.css once on the client so
// every chart uses the token palette instead of carrying its own hex.
const VARS = {
  bg: "--color-bg",
  surface1: "--color-surface-1",
  surface2: "--color-surface-2",
  border: "--color-border",
  borderStrong: "--color-border-strong",
  track: "--color-track",
  textPrimary: "--color-text-primary",
  textSecondary: "--color-text-secondary",
  textTertiary: "--color-text-tertiary",
  negative: "--color-negative",
  positive: "--color-positive",
  accent: "--color-accent",
  accentInk: "--color-accent-ink",
  lavender: "--color-lavender",
  lavenderInk: "--color-lavender-ink",
  warning: "--color-warning",
  surfaceWarm: "--color-surface-warm",
  borderWarm: "--color-border-warm",
  surfaceElevated: "--color-surface-elevated",
  sage: "--color-series-sage",
  sand: "--color-series-sand",
  slate: "--color-series-slate",
  rose: "--color-series-rose",
  stone: "--color-series-stone",
  tierPrestige: "--color-tier-prestige",
  tierSelect: "--color-tier-select",
  tierUrban: "--color-tier-urban",
  tierGroup: "--color-tier-group",
} as const;

// Semantic aliases for chart data series. Color meaning is the same everywhere:
// ink = actual / paid, orange = this period or needs attention, lavender =
// scheduled / projected, green = matched, red = failed and negative values only.
export type ChartSemanticColors = {
  primary: string;
  comparison: string;
  projected: string;
  current: string;
  positive: string;
  negative: string;
  warning: string;
  target: string;
  gridline: string;
  axisText: string;
  /** Series slots, in order: ink, orange, lavender, sage, sand, slate, rose, stone. */
  catBlue: string;
  catOrange: string;
  catGreen: string;
  catPurple: string;
  catRed: string;
  catTeal: string;
  catPink: string;
  catIndigo: string;
  catYellow: string;
};

export type ChartColors = Record<keyof typeof VARS, string> & ChartSemanticColors;

// Mirrors :root in globals.css, for the server render and if a variable can't be read.
const LIGHT_FALLBACK: Record<keyof typeof VARS, string> = {
  bg: "#f2f1ee",
  surface1: "#ffffff",
  surface2: "#f4f3f0",
  border: "#eceae6",
  borderStrong: "#e0ddd8",
  track: "#ecebe8",
  textPrimary: "#1c1c1e",
  textSecondary: "#6e6e73",
  textTertiary: "#8e8e93",
  negative: "#d70015",
  positive: "#2e8a4e",
  accent: "#e67856",
  accentInk: "#b4522b",
  lavender: "#c6c1e7",
  lavenderInk: "#5e52a8",
  warning: "#b4522b",
  surfaceWarm: "#1c1c1e",
  borderWarm: "#eceae6",
  surfaceElevated: "#ffffff",
  sage: "#9db8a0",
  sand: "#d6c4a3",
  slate: "#8d9db2",
  rose: "#e2a8a0",
  stone: "#b8b4ae",
  tierPrestige: "#8a6a3a",
  tierSelect: "#3a5a72",
  tierUrban: "#4a6a4a",
  tierGroup: "#7c1f2e",
};

function withSemanticAliases(base: Record<keyof typeof VARS, string>): ChartColors {
  return {
    ...base,
    primary: base.textPrimary,
    comparison: base.lavender,
    projected: base.lavender,
    current: base.accent,
    target: base.textTertiary,
    gridline: base.border,
    axisText: base.textTertiary,
    catBlue: base.textPrimary,
    catOrange: base.accent,
    catGreen: base.lavender,
    catPurple: base.sage,
    catRed: base.sand,
    catTeal: base.slate,
    catPink: base.rose,
    catIndigo: base.stone,
    catYellow: base.track,
  };
}

const SERVER_COLORS = withSemanticAliases(LIGHT_FALLBACK);
let clientColors: ChartColors | null = null;

function readClientColors(): ChartColors {
  if (clientColors) return clientColors;
  // Charts sit inside boxes, which can have their own tone (black boxes on a
  // light page): read the colours a box gets, else the page's.
  const styles = getComputedStyle(document.querySelector("[data-card]") ?? document.documentElement);
  const result = {} as Record<keyof typeof VARS, string>;
  for (const key of Object.keys(VARS) as (keyof typeof VARS)[]) {
    const value = styles.getPropertyValue(VARS[key]).trim();
    result[key] = value || LIGHT_FALLBACK[key];
  }
  clientColors = withSemanticAliases(result);
  return clientColors;
}

// Night mode and box colours change the variables on <html>: read them again.
function subscribe(onChange: () => void) {
  const observer = new MutationObserver(() => {
    clientColors = null;
    onChange();
  });
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-wallpaper", "data-box", "style"] });
  return () => observer.disconnect();
}

export function useChartColors(): ChartColors {
  return useSyncExternalStore(subscribe, readClientColors, () => SERVER_COLORS);
}

/** Series palette for 4+ series: ink, orange, lavender, then the muted tones. */
export function categoryPalette(colors: ChartColors): string[] {
  return [colors.textPrimary, colors.accent, colors.lavender, colors.sage, colors.sand, colors.slate, colors.rose, colors.stone];
}

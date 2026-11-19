"use client";

import { useSyncExternalStore } from "react";

// Recharts can't read Tailwind classes — colors have to be resolved strings.
// This reads the CSS custom properties from globals.css once on the client
// so every chart uses the token palette instead of carrying its own hex.
const VARS = {
  bg: "--color-bg",
  surface1: "--color-surface-1",
  surface2: "--color-surface-2",
  border: "--color-border",
  borderStrong: "--color-border-strong",
  textPrimary: "--color-text-primary",
  textSecondary: "--color-text-secondary",
  textTertiary: "--color-text-tertiary",
  negative: "--color-negative",
  positive: "--color-positive",
  accent: "--color-accent",
  warning: "--color-warning",
  surfaceWarm: "--color-surface-warm",
  borderWarm: "--color-border-warm",
  surfaceElevated: "--color-surface-elevated",
  catBlue: "--color-cat-blue",
  catOrange: "--color-cat-orange",
  catGreen: "--color-cat-green",
  catPurple: "--color-cat-purple",
  catRed: "--color-cat-red",
  catTeal: "--color-cat-teal",
  catPink: "--color-cat-pink",
  catIndigo: "--color-cat-indigo",
  catYellow: "--color-cat-yellow",
  tierPrestige: "--color-tier-prestige",
  tierSelect: "--color-tier-select",
  tierUrban: "--color-tier-urban",
  tierGroup: "--color-tier-group",
} as const;

// Semantic aliases for chart DATA series (lines/bars/cells). `gridline` and
// `axisText` are documented aliases of the border/textTertiary tokens.
export type ChartSemanticColors = {
  primary: string;
  comparison: string;
  positive: string;
  negative: string;
  warning: string;
  target: string;
  gridline: string;
  axisText: string;
};

export type ChartColors = Record<keyof typeof VARS, string> & ChartSemanticColors;

// Mirrors :root in globals.css — used for the server render and if a
// variable can't be read.
const LIGHT_FALLBACK: Record<keyof typeof VARS, string> = {
  bg: "#faf9f6",
  surface1: "#f7f7f8",
  surface2: "#f0f0f2",
  border: "#e5e5ea",
  borderStrong: "#d1d1d6",
  textPrimary: "#1d1d1f",
  textSecondary: "#6e6e73",
  textTertiary: "#8e8e93",
  negative: "#d70015",
  positive: "#248a3d",
  accent: "#0071e3",
  warning: "#b25000",
  surfaceWarm: "#2b2621",
  borderWarm: "#e8e2d8",
  surfaceElevated: "#ffffff",
  catBlue: "#0071e3",
  catOrange: "#ff9500",
  catGreen: "#34c759",
  catPurple: "#af52de",
  catRed: "#ff3b30",
  catTeal: "#5ac8fa",
  catPink: "#ff2d92",
  catIndigo: "#5856d6",
  catYellow: "#ffcc00",
  tierPrestige: "#8a6a3a",
  tierSelect: "#3a5a72",
  tierUrban: "#4a6a4a",
  tierGroup: "#7c1f2e",
};

function withSemanticAliases(base: Record<keyof typeof VARS, string>): ChartColors {
  return {
    ...base,
    primary: base.textPrimary,
    comparison: base.accent,
    target: base.warning,
    gridline: base.border,
    axisText: base.textTertiary,
  };
}

const SERVER_COLORS = withSemanticAliases(LIGHT_FALLBACK);
let clientColors: ChartColors | null = null;

function readClientColors(): ChartColors {
  if (clientColors) return clientColors;
  const styles = getComputedStyle(document.documentElement);
  const result = {} as Record<keyof typeof VARS, string>;
  for (const key of Object.keys(VARS) as (keyof typeof VARS)[]) {
    const value = styles.getPropertyValue(VARS[key]).trim();
    result[key] = value || LIGHT_FALLBACK[key];
  }
  clientColors = withSemanticAliases(result);
  return clientColors;
}

const noopSubscribe = () => () => {};

export function useChartColors(): ChartColors {
  return useSyncExternalStore(noopSubscribe, readClientColors, () => SERVER_COLORS);
}

export function categoryPalette(colors: ChartColors): string[] {
  return [colors.catBlue, colors.catOrange, colors.catGreen, colors.catPurple, colors.catRed, colors.catTeal, colors.catPink, colors.catIndigo, colors.catYellow];
}

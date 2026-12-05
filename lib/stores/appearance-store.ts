"use client";

import { useSyncExternalStore } from "react";
import {
  APPEARANCE_KEY,
  DEFAULT_BOX,
  DEFAULT_BOX_STYLE,
  DEFAULT_THEME,
  DEFAULT_WALLPAPER,
  applyAppearance,
  isTheme,
  toBox,
  toWallpaper,
  type AppearanceChoice,
  type BoxStyle,
  type ThemeChoice,
  type Tone,
} from "@/lib/appearance";

type Appearance = AppearanceChoice;
const SERVER: Appearance = { theme: DEFAULT_THEME, wallpaper: DEFAULT_WALLPAPER, box: DEFAULT_BOX, boxStyle: DEFAULT_BOX_STYLE };

let state: Appearance | null = null;
const listeners = new Set<() => void>();

function read(): Appearance {
  if (state) return state;
  if (typeof window === "undefined") return SERVER;
  let a: Record<string, unknown> = {};
  try {
    a = (JSON.parse(localStorage.getItem(APPEARANCE_KEY) || "{}") as Record<string, unknown>) || {};
  } catch {
    // Storage blocked: defaults.
  }
  state = {
    theme: isTheme(a.theme) ? a.theme : DEFAULT_THEME,
    wallpaper: toWallpaper(a.wallpaper),
    box: toBox(a.box),
    boxStyle: a.boxStyle === "glass" ? "glass" : DEFAULT_BOX_STYLE,
  };
  watchSystemTheme();
  return state;
}

// Match computer: follow the device when it switches between light and dark.
let watching = false;
function watchSystemTheme() {
  if (watching || typeof window === "undefined") return;
  watching = true;
  try {
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
      if (state?.theme !== "auto") return;
      applyAppearance(state);
      listeners.forEach((l) => l());
    });
  } catch {
    // Old browsers: Match computer is read once, when the page loads.
  }
}

function write(next: Appearance) {
  state = next;
  applyAppearance(next);
  try {
    localStorage.setItem(APPEARANCE_KEY, JSON.stringify(next));
  } catch {
    // Storage blocked: the choice applies for this visit only.
  }
  listeners.forEach((l) => l());
}

export function setTheme(theme: ThemeChoice) {
  write({ ...read(), theme });
}
export function setWallpaper(wallpaper: Tone) {
  write({ ...read(), wallpaper });
}
export function setBox(box: Tone) {
  write({ ...read(), box });
}
export function setBoxStyle(boxStyle: BoxStyle) {
  write({ ...read(), boxStyle });
}
/** Back to light mode, white wallpaper, warm grey solid boxes. */
export function resetAppearance() {
  write({ ...SERVER });
}

export function useAppearance(): Appearance {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    read,
    () => SERVER
  );
}

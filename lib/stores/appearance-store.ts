"use client";

import { useSyncExternalStore } from "react";
import { APPEARANCE_KEY, DEFAULT_WALLPAPER, DEFAULT_WINDOW, isWallpaper, type WallpaperId, type WindowStyle } from "@/lib/appearance";

type Appearance = { wallpaper: WallpaperId; window: WindowStyle };
const SERVER: Appearance = { wallpaper: DEFAULT_WALLPAPER, window: DEFAULT_WINDOW };

let state: Appearance | null = null;
const listeners = new Set<() => void>();

function read(): Appearance {
  if (state) return state;
  // The head script already applied the saved choice to <html>; read it back from there.
  const html = typeof document !== "undefined" ? document.documentElement : null;
  const w = html?.getAttribute("data-wallpaper");
  const s = html?.getAttribute("data-window");
  state = { wallpaper: isWallpaper(w) ? w : DEFAULT_WALLPAPER, window: s === "frosted" ? "frosted" : DEFAULT_WINDOW };
  return state;
}

function write(next: Appearance) {
  state = next;
  const html = document.documentElement;
  html.setAttribute("data-wallpaper", next.wallpaper);
  html.setAttribute("data-window", next.window);
  try {
    localStorage.setItem(APPEARANCE_KEY, JSON.stringify(next));
  } catch {
    // Storage blocked: the choice applies for this visit only.
  }
  listeners.forEach((l) => l());
}

export function setWallpaper(wallpaper: WallpaperId) {
  write({ ...read(), wallpaper });
}
export function setWindowStyle(window: WindowStyle) {
  write({ ...read(), window });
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

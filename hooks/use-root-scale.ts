"use client";

import { useSyncExternalStore } from "react";

// The interface scales from the root font size (16px at the 1440×900 design
// size). Recharts lays out in pixels, so axis widths and margins multiply by
// this to stay in step with the rem-based text around them.

function read(): number {
  const px = parseFloat(getComputedStyle(document.documentElement).fontSize);
  return Number.isFinite(px) && px > 0 ? px / 16 : 1;
}

function subscribe(cb: () => void) {
  window.addEventListener("resize", cb);
  return () => window.removeEventListener("resize", cb);
}

/** The current root scale: 1 at the design size, 0.85 to 1.25 on desktops. */
export function useRootScale(): number {
  return useSyncExternalStore(subscribe, read, () => 1);
}

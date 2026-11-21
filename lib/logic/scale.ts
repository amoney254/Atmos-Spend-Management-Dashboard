// The root font size the stylesheet computes (app/globals.css):
//   html { font-size: clamp(13.6px, min(calc(100vw / 90), calc(100vh / 56.25)), 20px) }
// i.e. 16px at the 1440×900 design size, 85%–125% of it, and 16px on phones.
// Mirrored here so QA and tests can reason about sizes.

export const DESIGN = { width: 1440, height: 900, rootPx: 16 } as const;
export const SCALE_MIN_PX = 13.6;
export const SCALE_MAX_PX = 20;
export const MOBILE_MAX_WIDTH = 639;
export const ROOT_FONT_SIZE_CSS = "clamp(13.6px, min(calc(100vw / 90), calc(100vh / 56.25)), 20px)";

export function rootFontPx(viewportWidth: number, viewportHeight: number): number {
  if (viewportWidth <= MOBILE_MAX_WIDTH) return 16;
  const fit = Math.min((viewportWidth / DESIGN.width) * DESIGN.rootPx, (viewportHeight / DESIGN.height) * DESIGN.rootPx);
  return Math.min(SCALE_MAX_PX, Math.max(SCALE_MIN_PX, fit));
}

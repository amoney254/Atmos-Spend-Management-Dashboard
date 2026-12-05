// Settings › Appearance. Four choices, saved in this browser and applied to
// <html> by the head script before first paint:
//   mode       Light, Dark, or Match computer (follows the device's setting)
//              → data-theme="light" | "dark"
//   wallpaper  White, Warm grey or Black → data-wallpaper
//   boxes      White, Warm grey or Black → data-box
//   box style  Solid, or Liquid glass (see-through, blurred, like iOS) → data-box-style
// The colours for each live in appearance-styles. Text colour follows what it
// sits on: light text on a black wallpaper or black boxes, dark text otherwise.

export type ThemeChoice = "light" | "dark" | "auto";
export type Tone = "white" | "grey" | "black";
export type BoxStyle = "solid" | "glass";

export const DEFAULT_THEME: ThemeChoice = "light";
export const DEFAULT_WALLPAPER: Tone = "white";
export const DEFAULT_BOX: Tone = "grey";
export const DEFAULT_BOX_STYLE: BoxStyle = "solid";
export const APPEARANCE_KEY = "atmos.appearance";

// `light` is the wallpaper colour; `box` is the box colour in light mode
// (warm grey boxes are a step darker than the warm grey wallpaper).
export const TONES: { id: Tone; label: string; light: string; box: string; dark: string }[] = [
  { id: "white", label: "White", light: "#FFFFFF", box: "#FFFFFF", dark: "#2C2C2E" },
  { id: "grey", label: "Warm grey", light: "#F2F1EE", box: "#EBEAE6", dark: "#1F1F22" },
  { id: "black", label: "Black", light: "#000000", box: "#161618", dark: "#000000" },
];

export const isTheme = (v: unknown): v is ThemeChoice => v === "light" || v === "dark" || v === "auto";
export const isTone = (v: unknown): v is Tone => v === "white" || v === "grey" || v === "black";

/** Earlier versions saved other wallpapers and box colours: map them to the nearest choice. */
export function toWallpaper(v: unknown): Tone {
  if (isTone(v)) return v;
  if (v === "stone" || v === "sand") return "grey";
  return DEFAULT_WALLPAPER;
}
export function toBox(v: unknown): Tone {
  if (isTone(v)) return v;
  if (v === "warm-grey") return "grey";
  return DEFAULT_BOX;
}

/** Whether dark mode is on right now: Dark, or Match computer on a device set to dark. */
export function resolveDark(theme: ThemeChoice): boolean {
  if (theme === "dark") return true;
  if (theme !== "auto" || typeof window === "undefined") return false;
  try {
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
  } catch {
    return false;
  }
}

export type AppearanceChoice = { theme: ThemeChoice; wallpaper: Tone; box: Tone; boxStyle: BoxStyle };

// Inline colours an earlier version set on <html>; cleared so the stylesheet decides.
const OLD_VARS = ["--color-surface-1", "--color-surface-2", "--color-track", "--color-border", "--shadow-card", "--wallpaper-custom"];

/** Applies every appearance choice to <html>. */
export function applyAppearance(a: AppearanceChoice) {
  const html = document.documentElement;
  const dark = resolveDark(a.theme);
  html.setAttribute("data-theme", dark ? "dark" : "light");
  html.style.colorScheme = dark || a.wallpaper === "black" ? "dark" : "light";
  html.setAttribute("data-wallpaper", a.wallpaper);
  html.setAttribute("data-box", a.box);
  html.setAttribute("data-box-style", a.boxStyle);
  for (const k of OLD_VARS) html.style.removeProperty(k);
}

/**
 * Runs in <head> before first paint: marks JS, sets the daypart from the
 * viewer's clock, and applies the saved mode, wallpaper, boxes and box style.
 * Storage can throw (private windows, blocked site data), so every read is
 * guarded. Kept in step with applyAppearance, toWallpaper and toBox above.
 */
export const HEAD_SCRIPT = `(function(){var d=document.documentElement;d.classList.add("js");try{var h=new Date().getHours();d.setAttribute("data-daypart",h>=5&&h<11?"morning":h>=11&&h<17?"day":h>=17&&h<20?"dusk":"night")}catch(e){}var a={};try{a=JSON.parse(localStorage.getItem("${APPEARANCE_KEY}")||"{}")||{}}catch(e){}var dk=a.theme==="dark";try{if(a.theme==="auto")dk=matchMedia("(prefers-color-scheme: dark)").matches}catch(e){}var T=["white","grey","black"],w=T.indexOf(a.wallpaper)>-1?a.wallpaper:(a.wallpaper==="stone"||a.wallpaper==="sand")?"grey":"${DEFAULT_WALLPAPER}",b=T.indexOf(a.box)>-1?a.box:"${DEFAULT_BOX}";d.setAttribute("data-theme",dk?"dark":"light");d.style.colorScheme=dk||w==="black"?"dark":"light";d.setAttribute("data-wallpaper",w);d.setAttribute("data-box",b);d.setAttribute("data-box-style",a.boxStyle==="glass"?"glass":"solid")})();`;

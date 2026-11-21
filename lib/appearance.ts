import type { Daypart } from "./photos";

// Settings › Appearance: the wallpaper behind the app window and how the
// window is drawn. Stored in this browser only; the head script applies both
// to <html> before first paint.

export type WallpaperId = "dynamic" | Daypart | "stone" | "sand" | "sage" | "mist" | "lilac" | "graphite" | "dawn" | "tide";
export type WindowStyle = "solid" | "frosted";

export type Wallpaper = { id: WallpaperId; label: string; kind: "dynamic" | "photo" | "color" | "gradient"; css?: string; dark?: boolean };

/** Only the four backdrops are wallpapers; page photos never are. */
export const WALLPAPERS: Wallpaper[] = [
  { id: "dynamic", label: "Dynamic", kind: "dynamic" },
  { id: "morning", label: "Morning", kind: "photo" },
  { id: "day", label: "Day", kind: "photo" },
  { id: "dusk", label: "Dusk", kind: "photo" },
  { id: "night", label: "Night", kind: "photo", dark: true },
  { id: "stone", label: "Stone", kind: "color", css: "#E7E3DD" },
  { id: "sand", label: "Sand", kind: "color", css: "#E9DCC6" },
  { id: "sage", label: "Sage", kind: "color", css: "#CBD5C4" },
  { id: "mist", label: "Mist", kind: "color", css: "#C9D4DC" },
  { id: "lilac", label: "Lilac", kind: "color", css: "#D8D2EA" },
  { id: "graphite", label: "Graphite", kind: "color", css: "#2C2C2E", dark: true },
  { id: "dawn", label: "Dawn", kind: "gradient", css: "linear-gradient(135deg, #F3D9C4 0%, #D8D2EA 100%)" },
  { id: "tide", label: "Tide", kind: "gradient", css: "linear-gradient(135deg, #C9D4DC 0%, #E7E3DD 100%)" },
];

export const WALLPAPER_IDS = WALLPAPERS.map((w) => w.id);
export const DEFAULT_WALLPAPER: WallpaperId = "dynamic";
export const DEFAULT_WINDOW: WindowStyle = "solid";
export const APPEARANCE_KEY = "atmos.appearance";

export function isWallpaper(v: unknown): v is WallpaperId {
  return typeof v === "string" && (WALLPAPER_IDS as string[]).includes(v);
}

/**
 * Runs in <head> before first paint: marks JS, sets the daypart from the
 * viewer's clock, and applies the saved wallpaper and window style. Storage
 * can throw (private windows, blocked site data), so every read is guarded.
 */
export const HEAD_SCRIPT = `(function(){var d=document.documentElement;d.classList.add("js");try{var h=new Date().getHours();d.setAttribute("data-daypart",h>=5&&h<11?"morning":h>=11&&h<17?"day":h>=17&&h<20?"dusk":"night")}catch(e){}var w="${DEFAULT_WALLPAPER}",s="${DEFAULT_WINDOW}";try{var a=JSON.parse(localStorage.getItem("${APPEARANCE_KEY}")||"{}");if(${JSON.stringify(WALLPAPER_IDS)}.indexOf(a.wallpaper)>-1)w=a.wallpaper;if(a.window==="frosted"||a.window==="solid")s=a.window}catch(e){}d.setAttribute("data-wallpaper",w);d.setAttribute("data-window",s)})();`;

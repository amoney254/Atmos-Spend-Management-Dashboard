import type { Daypart } from "@/lib/photos";

export type { Daypart };

// The backdrop and the Overview greeting follow the viewer's own clock. This is
// the only place the real clock is used; all data stays on SEED_NOW.
export const DAYPART_STARTS: { part: Daypart; hour: number }[] = [
  { part: "morning", hour: 5 },
  { part: "day", hour: 11 },
  { part: "dusk", hour: 17 },
  { part: "night", hour: 20 },
];

export function daypartFor(hour: number): Daypart {
  if (hour >= 5 && hour < 11) return "morning";
  if (hour >= 11 && hour < 17) return "day";
  if (hour >= 17 && hour < 20) return "dusk";
  return "night";
}

/**
 * Runs in <head> before first paint: marks JS as available and sets the
 * daypart, so CSS picks the backdrop and greeting with no flicker. Without JS
 * the server value ("morning") stays.
 */
export const DAYPART_SCRIPT = `(function(){var d=document.documentElement;d.classList.add("js");try{var h=new Date().getHours();d.setAttribute("data-daypart",h>=5&&h<11?"morning":h>=11&&h<17?"day":h>=17&&h<20?"dusk":"night")}catch(e){}})();`;

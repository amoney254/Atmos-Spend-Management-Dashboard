"use client";

import { useEffect, useRef } from "react";
import { BACKDROPS } from "@/lib/photos";
import { daypartFor, type Daypart } from "@/lib/daypart";

const PARTS: Daypart[] = ["morning", "day", "dusk", "night"];
const CROSSFADE_MS = 1200;
const CHECK_EVERY_MS = 60_000;

/**
 * The photo behind the app window, chosen by the viewer's time of day. CSS
 * picks the layer from <html data-daypart> (set before first paint), so only
 * one image loads. If the daypart changes while the app is open, the old layer
 * keeps its image while it fades out and the new one fades in.
 */
export function Backdrop() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const html = document.documentElement;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function check() {
      const current = html.getAttribute("data-daypart") as Daypart | null;
      const next = daypartFor(new Date().getHours());
      if (!current || current === next) return;
      const leaving = ref.current?.querySelector<HTMLElement>(`[data-part="${current}"]`);
      leaving?.setAttribute("data-leaving", "");
      html.setAttribute("data-daypart", next);
      clearTimeout(timer);
      timer = setTimeout(() => leaving?.removeAttribute("data-leaving"), CROSSFADE_MS + 100);
    }
    const interval = setInterval(check, CHECK_EVERY_MS);
    return () => {
      clearInterval(interval);
      clearTimeout(timer);
    };
  }, []);

  return (
    <div ref={ref} className="backdrop" aria-hidden>
      {PARTS.map((part) => (
        <div
          key={part}
          className="backdrop-layer"
          data-part={part}
          style={{ ["--img" as string]: `url(${BACKDROPS[part].src})`, ["--avg" as string]: BACKDROPS[part].averageColor }}
        />
      ))}
    </div>
  );
}

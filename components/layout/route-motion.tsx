"use client";

import { useLayoutEffect, useRef } from "react";

export const MAX_STAGGERED_CARDS = 8;

// The first render after a hard load is already animating from server HTML;
// indexing its cards mid-animation would restart them, so only client
// navigations get the stagger.
let hydrated = false;

/**
 * Route content fades up 8px. Cards present when the route mounts enter one
 * after another (40ms apart, the first 8; the rest together). Cards that mount
 * later (skeleton → content) crossfade in 200ms instead, with no movement.
 */
export function RouteMotion({ children, className }: { children: React.ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!hydrated) {
      hydrated = true;
      return;
    }
    const cards = ref.current?.querySelectorAll<HTMLElement>("[data-card]") ?? [];
    cards.forEach((el, i) => {
      el.style.setProperty("--card-i", String(Math.min(i, MAX_STAGGERED_CARDS)));
      el.setAttribute("data-enter", "");
    });
  }, []);

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}

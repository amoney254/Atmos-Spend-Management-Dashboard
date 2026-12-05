"use client";

import { useCallback, useEffect, useState } from "react";
import { cn } from "@/lib/utils";

type Rect = { x: number; width: number };

/**
 * A soft pill that follows the pointer along a row of tabs: it fades in under
 * the first tab the mouse reaches, then glides from tab to tab, and fades out
 * when the mouse leaves the row. Tabs are the row's children marked
 * data-indicator-key (the same marker the selected-tab indicator uses).
 */
export function useHoverSlider(ref: React.RefObject<HTMLElement | null>) {
  const [rect, setRect] = useState<Rect | null>(null);
  const [shown, setShown] = useState(false);
  const [glide, setGlide] = useState(false);

  const measure = useCallback(
    (el: HTMLElement): Rect | null => {
      const row = ref.current;
      if (!row) return null;
      const r = el.getBoundingClientRect();
      const c = row.getBoundingClientRect();
      return { x: r.left - c.left + row.scrollLeft, width: r.width };
    },
    [ref]
  );

  useEffect(() => {
    const row = ref.current;
    if (!row) return;
    function over(e: PointerEvent) {
      if (e.pointerType === "touch") return;
      const tab = (e.target as HTMLElement).closest<HTMLElement>("[data-indicator-key]");
      if (!tab || !row!.contains(tab)) return;
      const next = measure(tab);
      if (!next) return;
      setShown((wasShown) => {
        // Glide only when moving from one tab to another; appear in place otherwise.
        setGlide(wasShown);
        return true;
      });
      setRect(next);
    }
    function leave() {
      setShown(false);
    }
    row.addEventListener("pointerover", over);
    row.addEventListener("pointerleave", leave);
    return () => {
      row.removeEventListener("pointerover", over);
      row.removeEventListener("pointerleave", leave);
    };
  }, [ref, measure]);

  return { rect, shown, glide };
}

/** The pill itself. Render it inside the row, before the selected-tab indicator. */
export function HoverSlider({ rect, shown, glide, className }: { rect: Rect | null; shown: boolean; glide: boolean; className?: string }) {
  if (!rect) return null;
  return (
    <span
      aria-hidden
      data-hover-slider=""
      className={cn("pointer-events-none absolute left-0 rounded-full bg-text-primary/[0.07]", className)}
      style={{
        width: rect.width,
        transform: `translateX(${rect.x}px)`,
        opacity: shown ? 1 : 0,
        transition: glide
          ? "transform 320ms cubic-bezier(0.22, 1, 0.36, 1), width 320ms cubic-bezier(0.22, 1, 0.36, 1), opacity 160ms ease"
          : "opacity 160ms ease",
      }}
    />
  );
}

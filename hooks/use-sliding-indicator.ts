"use client";

import { useCallback, useLayoutEffect, useState, type RefObject } from "react";

export type IndicatorRect = { x: number; width: number };

/**
 * Measures the active item (matched by `[data-indicator-key="<key>"]`) inside
 * `containerRef`, so a single indicator element can slide between items.
 * Until it has measured, `rect` is null and the active item paints its own
 * background, so server HTML and the first client paint look the same.
 * `animate` turns on after the first measurement, so the indicator never
 * slides in from the left edge on load.
 */
export function useSlidingIndicator(containerRef: RefObject<HTMLElement | null>, activeKey: string | null) {
  const [rect, setRect] = useState<IndicatorRect | null>(null);
  const [animate, setAnimate] = useState(false);

  const measure = useCallback(() => {
    const container = containerRef.current;
    if (!container || !activeKey) {
      setRect(null);
      return;
    }
    const el = container.querySelector<HTMLElement>(`[data-indicator-key="${CSS.escape(activeKey)}"]`);
    if (!el || el.offsetWidth === 0) {
      setRect(null);
      return;
    }
    setRect((prev) => (prev && prev.x === el.offsetLeft && prev.width === el.offsetWidth ? prev : { x: el.offsetLeft, width: el.offsetWidth }));
  }, [containerRef, activeKey]);

  useLayoutEffect(() => {
    measure();
  }, [measure]);

  useLayoutEffect(() => {
    if (!rect || animate) return;
    const raf = requestAnimationFrame(() => setAnimate(true));
    return () => cancelAnimationFrame(raf);
  }, [rect, animate]);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(container);
    for (const child of Array.from(container.querySelectorAll("[data-indicator-key]"))) ro.observe(child);
    return () => ro.disconnect();
  }, [containerRef, measure]);

  return { rect, animate };
}

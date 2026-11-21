"use client";

import { useEffect, useState, type RefObject } from "react";

/** An element's content height in rem, kept current with a ResizeObserver. Null until measured. */
export function useElementRem(ref: RefObject<HTMLElement | null>): number | null {
  const [rem, setRem] = useState<number | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      const root = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      setRem(el.clientHeight / root);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [ref]);
  return rem;
}

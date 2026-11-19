"use client";

import { useEffect, useState, type RefObject } from "react";

const SKIP = process.env.NODE_ENV === "test";

export type ViewPhase = "pending" | "run" | "done";

/**
 * "pending" until 30% of the element is visible, then "run" (the caller plays
 * its entrance) and "done". Under tests it is undefined, and under reduced
 * motion it goes straight to "done", so nothing animates.
 */
export function useFirstView(ref: RefObject<HTMLElement | null>, durationMs = 700): ViewPhase | undefined {
  const [phase, setPhase] = useState<ViewPhase | undefined>(SKIP ? undefined : "pending");
  useEffect(() => {
    if (SKIP) return;
    const el = ref.current;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (!el || reduced || typeof IntersectionObserver === "undefined") {
      const id = requestAnimationFrame(() => setPhase("done"));
      return () => cancelAnimationFrame(id);
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting && e.intersectionRatio >= 0.3)) return;
        io.disconnect();
        setPhase("run");
        timer = setTimeout(() => setPhase("done"), durationMs + 50);
      },
      { threshold: [0, 0.3] }
    );
    io.observe(el);
    return () => {
      io.disconnect();
      clearTimeout(timer);
    };
  }, [ref, durationMs]);
  return phase;
}

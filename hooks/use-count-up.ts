"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

const SKIP = process.env.NODE_ENV === "test";
const FIRST_MS = 900;
const CHANGE_MS = 500;
const VISIBLE_SHARE = 0.3;

export type CountPhase = "pending" | "running" | "done";

// Close to --ease-out, cubic-bezier(.22, 1, .36, 1).
const easeOut = (t: number) => 1 - Math.pow(1 - t, 4);

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Counts a figure up from 0 the first time 30% of it is visible (900ms), then
 * tweens from the old to the new value when it changes (500ms). Returns the
 * value to draw this frame (null = draw the final value) and the phase, which
 * <Figure> mirrors into data-countup so CSS can hide it until counting starts.
 * Under tests and prefers-reduced-motion it shows the final value at once.
 */
export function useCountUp(target: number, ref: RefObject<HTMLElement | null>): { value: number | null; phase: CountPhase } {
  const [phase, setPhase] = useState<CountPhase>(SKIP ? "done" : "pending");
  const [value, setValue] = useState<number | null>(null);
  const raf = useRef(0);
  const shown = useRef<number | null>(null);
  const settled = useRef(target);

  function run(from: number, to: number, ms: number) {
    cancelAnimationFrame(raf.current);
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / ms);
      const v = from + (to - from) * easeOut(t);
      shown.current = v;
      if (t < 1) {
        setValue(v);
        raf.current = requestAnimationFrame(step);
      } else {
        shown.current = null;
        settled.current = to;
        setValue(null);
        setPhase("done");
      }
    };
    raf.current = requestAnimationFrame(step);
  }

  // First view.
  useEffect(() => {
    if (SKIP) return;
    const el = ref.current;
    if (!el || prefersReducedMotion() || typeof IntersectionObserver === "undefined") {
      const id = requestAnimationFrame(() => setPhase("done"));
      return () => cancelAnimationFrame(id);
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting && e.intersectionRatio >= VISIBLE_SHARE)) return;
        io.disconnect();
        setPhase("running");
        setValue(0);
        run(0, settled.current, FIRST_MS);
      },
      { threshold: [0, VISIBLE_SHARE] }
    );
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Value changes (property scope, date range): tween, never replay the entrance.
  useEffect(() => {
    if (SKIP || target === settled.current) return;
    if (phase === "pending") {
      settled.current = target;
      return;
    }
    if (prefersReducedMotion()) {
      settled.current = target;
      return;
    }
    const from = shown.current ?? settled.current;
    settled.current = target;
    run(from, target, CHANGE_MS);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  return { value, phase };
}

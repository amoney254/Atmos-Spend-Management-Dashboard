"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

const DEFAULT_THRESHOLD = 80;

/**
 * "Sticky bottom" scroll pattern for streaming/growing content, matching
 * Claude's chat UX: auto-scrolls to the latest content only while the user
 * is already at (or very near) the bottom, and stops the instant they
 * scroll away — a streaming response keeps growing below without dragging
 * the view back down. Scrolling back within `threshold`px of the bottom
 * re-engages it.
 *
 * Pass a `containerRef` for content inside a dedicated `overflow-y-auto`
 * pane; omit it to track the window/document itself (the common case for
 * a page that scrolls as a whole, with no inner scroll container).
 */
export function useStickyScroll<T extends HTMLElement>(containerRef?: RefObject<T | null>, threshold = DEFAULT_THRESHOLD) {
  const [isPinned, setIsPinned] = useState(true);
  // Mirrors isPinned but is written synchronously inside the scroll handler,
  // ahead of React's render — requestAutoScroll's rAF callback reads this
  // (not the closed-over `isPinned` state) so a manual scroll-up that lands
  // between "schedule the frame" and "the frame fires" always wins instead
  // of being overridden by a stale pinned=true from a render or two ago.
  const isPinnedRef = useRef(true);
  const rafRef = useRef<number | null>(null);
  // Last observed scrollTop/scrollHeight, used to tell "the user just
  // nudged upward" from "content grew and we're still near the bottom" —
  // and from "content shrank and the browser clamped scrollTop for us"
  // (e.g. Hollister's activity log condensing to one line mid-stream) —
  // see handleScroll.
  const lastScrollTopRef = useRef(0);
  const lastScrollHeightRef = useRef(0);

  const getMetrics = useCallback(() => {
    const el = containerRef?.current;
    if (el) return { scrollTop: el.scrollTop, scrollHeight: el.scrollHeight, clientHeight: el.clientHeight };
    const doc = document.documentElement;
    return { scrollTop: window.scrollY, scrollHeight: doc.scrollHeight, clientHeight: window.innerHeight };
  }, [containerRef]);

  useEffect(() => {
    function handleScroll() {
      const { scrollTop, scrollHeight, clientHeight } = getMetrics();
      // If the content itself shrank (e.g. Hollister's "Hollister is
      // working" checklist condensing to a single summary line before
      // streaming starts), the browser clamps scrollTop for us to stay in
      // bounds — that clamp looks identical to a manual scroll-up but isn't
      // one, so it must never be allowed to disengage pinning.
      const contentShrank = scrollHeight < lastScrollHeightRef.current;
      // Disengage the instant the user moves upward at all, rather than
      // waiting for them to cross `threshold`px away from the bottom. A
      // slow drag-scroll (trackpad, or a real mouse wheel in small steps)
      // advances only a few px per tick — gating disengage on distance let
      // the still-pinned state re-trigger requestAutoScroll on the very
      // next streaming tick and cancel out that tiny nudge before the user
      // could ever accumulate past the threshold, i.e. scrolling up felt
      // like it didn't work at all. Our own bottom-snap calls only ever
      // move scrollTop down/unchanged, so this never misfires on them.
      // Re-engagement still uses the distance threshold (only once the user
      // has scrolled back down close enough to the bottom).
      const movedUp = !contentShrank && scrollTop < lastScrollTopRef.current - 1;
      lastScrollTopRef.current = scrollTop;
      lastScrollHeightRef.current = scrollHeight;

      const pinned = movedUp ? false : scrollHeight - scrollTop - clientHeight < threshold;
      isPinnedRef.current = pinned;
      setIsPinned(pinned);
    }
    const el = containerRef?.current;
    if (el) {
      el.addEventListener("scroll", handleScroll, { passive: true });
      return () => el.removeEventListener("scroll", handleScroll);
    }
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, [containerRef, getMetrics, threshold]);

  const scrollToBottom = useCallback(
    (behavior: ScrollBehavior = "auto") => {
      const el = containerRef?.current;
      if (el) el.scrollTo({ top: el.scrollHeight, behavior });
      else window.scrollTo({ top: document.documentElement.scrollHeight, behavior });
    },
    [containerRef]
  );

  // Call from an effect keyed on whatever grows (message count, streamed
  // text, …). Batches to at most one scroll write per animation frame, and
  // only actually moves the view while the user is pinned to bottom — this
  // is what prevents per-character streaming ticks from causing jitter, and
  // the re-check inside the rAF callback (not just before scheduling it) is
  // what prevents a just-issued manual scroll-up from being clobbered.
  const requestAutoScroll = useCallback(() => {
    if (!isPinnedRef.current) return;
    if (rafRef.current !== null) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      if (!isPinnedRef.current) return;
      scrollToBottom("auto");
    });
  }, [scrollToBottom]);

  // For the "Jump to latest" affordance — smooth-scrolls and re-pins.
  const jumpToLatest = useCallback(() => {
    isPinnedRef.current = true;
    setIsPinned(true);
    scrollToBottom("smooth");
  }, [scrollToBottom]);

  // For initial mount / switching to a different thread — snaps to bottom
  // once, without animating, and (re)engages pinning.
  const resetToBottom = useCallback(() => {
    isPinnedRef.current = true;
    setIsPinned(true);
    scrollToBottom("auto");
  }, [scrollToBottom]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  return { isPinned, requestAutoScroll, jumpToLatest, resetToBottom };
}

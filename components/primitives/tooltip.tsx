"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { cn } from "@/lib/utils";

const OPEN_DELAY_MS = 200;
const CLOSE_GRACE_MS = 80;
const TOOLTIP_WIDTH = 280;
const TRIGGER_GAP = 8;
const VIEWPORT_MARGIN = 8;
// Rough worst-case height (title + ~3 wrapped lines + padding) used only to
// decide whether there's room above the trigger — exact height depends on
// content length and isn't known until after render.
const ESTIMATED_HEIGHT = 110;

const ARROW_SIZE = 8;
const ARROW_INSET = 12; // keeps the arrow clear of the tooltip's rounded corners

type Coords = { top: number; left: number; placement: "top" | "bottom"; arrowLeft: number };

function computeCoords(rect: DOMRect): Coords {
  const fitsAbove = rect.top - TRIGGER_GAP - ESTIMATED_HEIGHT >= VIEWPORT_MARGIN;
  const placement: Coords["placement"] = fitsAbove ? "top" : "bottom";
  const top = placement === "top" ? rect.top - TRIGGER_GAP : rect.bottom + TRIGGER_GAP;
  const rawLeft = rect.left + rect.width / 2 - TOOLTIP_WIDTH / 2;
  const left = Math.max(VIEWPORT_MARGIN, Math.min(rawLeft, window.innerWidth - TOOLTIP_WIDTH - VIEWPORT_MARGIN));
  // Arrow stays aimed at the trigger's center even when the tooltip itself
  // got clamped away from center (e.g. near a viewport edge).
  const triggerCenter = rect.left + rect.width / 2;
  const arrowLeft = Math.max(ARROW_INSET, Math.min(triggerCenter - left, TOOLTIP_WIDTH - ARROW_INSET));
  return { top, left, placement, arrowLeft };
}

/**
 * Portal-based hover/focus tooltip — renders into document.body so it's
 * never clipped by an ancestor's overflow-hidden (the KPI card pattern this
 * exists for wraps its content in exactly that). Shows on hover (after a
 * short delay) or keyboard focus, stays open while the pointer is over the
 * trigger OR the tooltip itself, and flips below the trigger when there's
 * no room above. Also doubles as a tap-to-toggle for touch, since hover
 * doesn't fire there.
 */
export function Tooltip({ label, title, action, children }: { label: string; title?: string; /** A link shown under the label. */ action?: { label: string; href: string }; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<Coords | null>(null);
  const triggerRef = useRef<HTMLSpanElement>(null);
  const tooltipRef = useRef<HTMLSpanElement>(null);
  const openTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function clearTimers() {
    if (openTimer.current) {
      clearTimeout(openTimer.current);
      openTimer.current = null;
    }
    if (closeTimer.current) {
      clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  }

  function openNow() {
    if (triggerRef.current) setCoords(computeCoords(triggerRef.current.getBoundingClientRect()));
    setOpen(true);
  }

  function scheduleOpen() {
    clearTimers();
    openTimer.current = setTimeout(openNow, OPEN_DELAY_MS);
  }

  function scheduleClose() {
    if (openTimer.current) {
      clearTimeout(openTimer.current);
      openTimer.current = null;
    }
    closeTimer.current = setTimeout(() => setOpen(false), CLOSE_GRACE_MS);
  }

  function cancelClose() {
    if (closeTimer.current) {
      clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  }

  useEffect(() => clearTimers, []);

  // Close on scroll/resize (position would go stale) and on outside tap —
  // the latter is what makes tap-to-toggle on touch dismissible.
  useEffect(() => {
    if (!open) return;
    function onReposition() {
      setOpen(false);
    }
    function onOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || tooltipRef.current?.contains(target)) return;
      setOpen(false);
    }
    window.addEventListener("scroll", onReposition, true);
    window.addEventListener("resize", onReposition);
    document.addEventListener("click", onOutside);
    return () => {
      window.removeEventListener("scroll", onReposition, true);
      window.removeEventListener("resize", onReposition);
      document.removeEventListener("click", onOutside);
    };
  }, [open]);

  return (
    <>
      <span
        ref={triggerRef}
        tabIndex={0}
        role="button"
        aria-expanded={open}
        className="relative inline-flex outline-none"
        onMouseEnter={scheduleOpen}
        onMouseLeave={scheduleClose}
        onFocus={openNow}
        onBlur={() => setOpen(false)}
        onClick={(e) => {
          // Prevents an ambient click-through when the icon sits inside a
          // clickable card/link — the icon's job is to toggle the tooltip
          // (touch devices have no hover), not trigger the parent.
          e.preventDefault();
          e.stopPropagation();
          if (open) setOpen(false);
          else openNow();
        }}
      >
        {children}
      </span>
      {open &&
        coords &&
        typeof document !== "undefined" &&
        createPortal(
          <span
            ref={tooltipRef}
            role="tooltip"
            onMouseEnter={cancelClose}
            onMouseLeave={scheduleClose}
            onClick={(e) => e.stopPropagation()}
            className={cn(
              "fixed z-[60] flex flex-col gap-1 whitespace-pre-line rounded-[9px] border border-border-warm bg-surface-elevated px-4 py-3.5 text-[12.5px] leading-relaxed text-surface-warm/85 shadow-lg"
            )}
            style={{
              top: coords.top,
              left: coords.left,
              width: TOOLTIP_WIDTH,
              transform: coords.placement === "top" ? "translateY(-100%)" : undefined,
            }}
          >
            {title && <span className="text-[10px] font-medium uppercase tracking-wider text-surface-warm/50">{title}</span>}
            {label}
            {action && (
              <Link href={action.href} className="text-[12px] font-medium text-surface-warm underline underline-offset-2">
                {action.label}
              </Link>
            )}
            <span
              className={cn(
                "absolute rotate-45 border-border-warm bg-surface-elevated",
                coords.placement === "top"
                  ? "bottom-0 translate-y-1/2 border-b border-r"
                  : "top-0 -translate-y-1/2 border-l border-t"
              )}
              style={{ left: coords.arrowLeft - ARROW_SIZE / 2, width: ARROW_SIZE, height: ARROW_SIZE }}
            />
          </span>,
          document.body
        )}
    </>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { diffDays } from "@/lib/dates";
import { formatDate } from "@/lib/format";

// ---------- Card motion (on by default, remembered in this browser) ----------

const MOTION_KEY = "atmos.cardMotion";

export function useCardMotion(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(true);
  useEffect(() => {
    try {
      if (localStorage.getItem(MOTION_KEY) === "off") setOn(false);
    } catch {
      // Storage blocked: motion stays on.
    }
  }, []);
  const set = (next: boolean) => {
    setOn(next);
    try {
      localStorage.setItem(MOTION_KEY, next ? "on" : "off");
    } catch {
      // Storage blocked: the choice lasts for this visit.
    }
  };
  return [on, set];
}

/** The small "Card motion" on/off switch in the box header. */
export function CardMotionSwitch({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className="flex items-center gap-2 rounded-full py-1 text-[max(11px,0.75rem)] text-text-secondary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30"
    >
      Card motion
      <span aria-hidden className={cn("relative h-[1.125rem] w-[1.875rem] rounded-full transition-colors duration-200", on ? "bg-text-primary" : "bg-border-strong")}>
        <span className={cn("absolute left-0.5 top-0.5 h-3.5 w-3.5 rounded-full bg-white shadow-[0_1px_2px_rgba(0,0,0,0.25)] transition-transform duration-200", on && "translate-x-3")} />
      </span>
    </button>
  );
}

// ---------- The Obsidian card ----------

/**
 * The ΛTMOS card in its Obsidian finish: matte black, a soft sheen and a
 * pressed-in wordmark, in the dashboard's own font. With motion on it sways
 * gently side to side, and tilts toward the pointer (with the sheen following
 * it) while hovered. The movement itself is styled in appearance-styles.
 */
export function ObsidianCard({ motion, holder, detail }: { motion: boolean; holder: string; detail: string }) {
  const card = useRef<HTMLDivElement>(null);

  function onMove(e: React.PointerEvent<HTMLDivElement>) {
    const el = card.current;
    if (!motion || !el || e.pointerType === "touch") return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    el.style.setProperty("--ry", `${((x - 0.5) * 22).toFixed(1)}deg`);
    el.style.setProperty("--rx", `${((0.5 - y) * 14).toFixed(1)}deg`);
    el.style.setProperty("--tx", `${((x - 0.5) * 14).toFixed(1)}px`);
    el.style.setProperty("--sx", `${Math.round(x * 100)}%`);
    el.style.setProperty("--sy", `${Math.round(y * 100)}%`);
    el.setAttribute("data-hover", "");
  }
  function onLeave() {
    card.current?.removeAttribute("data-hover");
  }

  return (
    <div className="atmos-card-stage flex shrink-0 items-center justify-center p-2" data-motion={motion ? "on" : "off"} onPointerMove={onMove} onPointerLeave={onLeave}>
      <div
        ref={card}
        role="img"
        aria-label={`ΛTMOS Corporate card, ${holder}`}
        className="atmos-card relative flex aspect-[1.586] w-[17.5rem] flex-col justify-between overflow-hidden rounded-[1rem] p-5 text-[#F5F5F7] shadow-[0_1.5rem_3rem_-1.25rem_rgba(0,0,0,0.55),0_0.125rem_0.375rem_rgba(0,0,0,0.12)] sm:w-[19.5rem]"
        style={{ background: "linear-gradient(160deg, #26262A 0%, #0E0E10 70%)" }}
      >
        <span aria-hidden className="pointer-events-none absolute inset-0" style={{ background: "linear-gradient(115deg, rgba(255,255,255,0) 30%, rgba(255,255,255,0.07) 45%, rgba(255,255,255,0) 60%)" }} />
        <span aria-hidden className="atmos-card-shine pointer-events-none absolute inset-0" />
        <div className="relative flex items-start justify-between">
          <span className="text-[1.0625rem] font-semibold tracking-[0.14em]" style={{ textShadow: "0 1px 0 rgba(255,255,255,.08), 0 -1px 0 rgba(0,0,0,.6)" }}>
            ΛTMOS
          </span>
          <span className="text-[max(11px,0.75rem)] uppercase tracking-[0.12em] text-[#8E8E93]">Corporate</span>
        </div>
        <div className="relative flex items-center gap-3" aria-hidden>
          <svg width="40" height="31" viewBox="0 0 44 34">
            <defs>
              <linearGradient id="obsidian-chip" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#E4CF9B" />
                <stop offset="1" stopColor="#A88A4E" />
              </linearGradient>
            </defs>
            <rect x="0.5" y="0.5" width="43" height="33" rx="6" fill="url(#obsidian-chip)" stroke="rgba(0,0,0,.25)" />
            <path d="M0 12h14M0 22h14M30 12h14M30 22h14M14 0v34M30 0v34M14 17h16" stroke="rgba(0,0,0,.28)" fill="none" />
          </svg>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#8E8E93" strokeWidth="1.8" strokeLinecap="round">
            <path d="M7 8a6 6 0 0 1 0 8M11 5.5a10 10 0 0 1 0 13M15 3a14 14 0 0 1 0 18" />
          </svg>
        </div>
        <div className="relative flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-[max(11px,0.75rem)] uppercase tracking-[0.16em]">{holder}</p>
            <p className="mt-1 truncate text-[max(11px,0.75rem)] tracking-[0.12em] text-[#8E8E93]">{detail}</p>
          </div>
          <span className="shrink-0 text-[max(11px,0.75rem)] text-[#8E8E93]">2.2% cash back</span>
        </div>
      </div>
    </div>
  );
}

// ---------- Billing cycle ----------

/** The month's cycle along the bottom of the box: opened, today, closes, due. */
export function BillingCycle({ start, today, closes, due, autopay, bare = false }: { start: string; today: string; closes: string; due: string; autopay: boolean; /** Without the top rule and spacing, for its own box. */ bare?: boolean }) {
  const total = diffDays(start, closes) + 1;
  const day = Math.min(total, Math.max(1, diffDays(start, today) + 1));
  const left = Math.max(0, diffDays(today, closes));
  const pct = (day / total) * 100;
  const month = new Date(`${start}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", timeZone: "UTC" });
  const stops = [
    { label: "Cycle opened", value: formatDate(start) },
    { label: "Today", value: formatDate(today), now: true },
    { label: "Statement closes", value: formatDate(closes) },
    { label: "Payment due", value: `${formatDate(due)}${autopay ? " · Autopay" : ""}` },
  ];
  return (
    <div className={bare ? undefined : "mt-6 border-t border-border pt-5"}>
      <div className="mb-2.5 flex justify-between gap-3 text-[max(11px,0.75rem)] text-text-secondary">
        <span>
          {month} cycle · day {day} of {total}
        </span>
        <span>{left === 0 ? "Closes today" : `${left} ${left === 1 ? "day" : "days"} left`}</span>
      </div>
      <div className="relative h-2 bg-track" role="progressbar" aria-label={`${month} billing cycle`} aria-valuemin={1} aria-valuemax={total} aria-valuenow={day}>
        <div className="h-full bg-text-primary" style={{ width: `${pct}%` }} />
        <span aria-hidden className="absolute -top-[0.3125rem] h-[1.125rem] w-0.5 bg-accent" style={{ left: `${pct}%` }} />
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stops.map((s) => (
          <div key={s.label}>
            <dt className={cn("text-[max(11px,0.75rem)]", s.now ? "text-accent-ink" : "text-text-tertiary")}>{s.label}</dt>
            <dd className="mt-1 text-[0.8125rem] tabular-nums text-text-primary">{s.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

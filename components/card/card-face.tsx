"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { cardColorField, deptShares, fieldBackground, fieldInset, DEPT_COLOR } from "@/lib/card-art";
import { DEPARTMENT_SHORT } from "@/lib/config/usali";
import { money } from "@/lib/format";
import type { Department } from "@/lib/types";

const MAX_TILT = 4;
const CROSSFADE_MS = 600;
const PEARL = "linear-gradient(118deg, rgba(255,255,255,0) 28%, rgba(255,255,255,0.32) 44%, rgba(236,232,255,0.18) 52%, rgba(255,240,228,0.12) 58%, rgba(255,255,255,0) 72%)";

export type CardState = "active" | "frozen" | "closed";

type Layer = { key: string; background: string };

/**
 * The Atmos card, colored by spend like Apple Card. A warm white face with a
 * faint pearl sheen; each department with spend this cycle owns a soft patch
 * of its color whose area matches its share of spend. White when nothing is spent. Tilts toward
 * the pointer (max 4°) while the blooms drift the other way, like light
 * moving across it; when the mix changes, the colors crossfade.
 */
export function CardFace({
  cardId,
  spend,
  name,
  last4,
  virtual = false,
  state = "active",
  size = "lg",
  caption,
  className,
}: {
  cardId: string;
  /** Replaces the masked number, e.g. "8 cards" on a department's face. */
  caption?: string;
  spend: Partial<Record<Department, number>>;
  name: string;
  last4: string;
  virtual?: boolean;
  state?: CardState;
  size?: "lg" | "md";
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const field = state === "closed" ? null : cardColorField(cardId, spend);
  const background = fieldBackground(field);
  const colored = !!field;
  const colorCount = field ? new Set(field.cells).size : 0;

  // Crossfade: keep the previous mix underneath while the new one fades in.
  const [layers, setLayers] = useState<Layer[]>([{ key: background, background }]);
  if (layers[layers.length - 1].key !== background) setLayers([layers[layers.length - 1], { key: background, background }]);
  useEffect(() => {
    if (layers.length < 2) return;
    const t = setTimeout(() => setLayers((l) => l.slice(-1)), CROSSFADE_MS + 50);
    return () => clearTimeout(t);
  }, [layers]);

  function onMove(e: React.PointerEvent<HTMLDivElement>) {
    const el = ref.current;
    if (!el || e.pointerType !== "mouse" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    el.style.setProperty("--rx", `${(0.5 - y) * 2 * MAX_TILT}deg`);
    el.style.setProperty("--ry", `${(x - 0.5) * 2 * MAX_TILT}deg`);
    el.style.setProperty("--bx", `${((0.5 - x) * 14) / 16}rem`);
    el.style.setProperty("--by", `${((0.5 - y) * 10) / 16}rem`);
    el.style.setProperty("--sx", `${x * 100}%`);
    el.style.setProperty("--sy", `${y * 100}%`);
    el.style.setProperty("--sheen", "1");
  }
  function onLeave() {
    const el = ref.current;
    if (!el) return;
    for (const p of ["--rx", "--ry"]) el.style.setProperty(p, "0deg");
    for (const p of ["--bx", "--by"]) el.style.setProperty(p, "0px");
    el.style.setProperty("--sheen", "0");
  }

  const ink = colored ? "text-white" : "text-[#78766F]";
  return (
    <div className={cn("card-face-wrap shrink-0", className)} style={{ perspective: "56.25rem" }}>
      <div
        ref={ref}
        onPointerMove={onMove}
        onPointerLeave={onLeave}
        role="img"
        aria-label={caption ? `${name}, ${caption}` : `${virtual ? "Virtual" : "Physical"} card ending ${last4}, ${name}${state !== "active" ? `, ${state}` : ""}`}
        data-blooms={colorCount}
        data-state={state}
        className={cn(
          "card-face relative flex aspect-[1.586/1] w-full flex-col justify-between overflow-hidden rounded-[1.125rem] bg-[#FAF9F7] shadow-[inset_0_0_0_1px_rgba(0,0,0,0.06),0_1px_0.125rem_rgba(0,0,0,0.04),0_0.875rem_2.125rem_-1rem_rgba(0,0,0,0.22)]",
          size === "lg" ? "p-5" : "p-4",
          state === "frozen" && "saturate-[0.15]",
          state === "closed" && "opacity-60"
        )}
      >
        <span className="card-blooms pointer-events-none absolute" style={fieldInset()} aria-hidden>
          {layers.map((l, i) => (
            <span
              key={l.key || "white"}
              className={cn("absolute inset-0", i > 0 && "card-bloom-in")}
              style={{ background: l.background || undefined, filter: size === "lg" ? "blur(2rem) saturate(1.12)" : "blur(1.375rem) saturate(1.08)", opacity: 0.9 }}
            />
          ))}
        </span>
        <span className="pointer-events-none absolute inset-0" style={{ backgroundImage: PEARL }} aria-hidden />
        <span className="card-sheen pointer-events-none absolute inset-0" aria-hidden />
        <div className="relative flex items-start justify-between">
          <span className={cn("text-[max(11px,0.75rem)] font-medium tracking-[0.32em]", ink)} style={colored ? { textShadow: "0 1px 0.625rem rgba(0,0,0,.18)" } : undefined}>
            ΛTMOS
          </span>
          {virtual && <span className={cn("rounded-full px-2 py-0.5 text-[max(11px,0.6875rem)] font-medium", colored ? "bg-white/30 text-white" : "bg-black/[0.05] text-[#78766F]")}>Virtual</span>}
        </div>
        <div className={cn("relative text-[0.8125rem]", ink)} style={colored ? { textShadow: "0 1px 0.625rem rgba(0,0,0,.2)" } : undefined}>
          <p className="truncate">{name}</p>
          <p className="tabular-nums tracking-[0.08em]">{caption ?? `•••• ${last4}`}</p>
        </div>
      </div>
    </div>
  );
}

/** 40×25 card face for list rows: the same blooms, no marks, cheap to draw. */
/**
 * List thumbnail: a plain 40×25 card, ink for physical cards and an outline for
 * virtual ones. The department colors stay on the card detail face; repeated
 * down a list they read as decoration rather than information.
 */
export function CardThumb({ virtual = false, state = "active" }: { cardId?: string; spend?: Partial<Record<Department, number>>; state?: CardState; virtual?: boolean }) {
  return (
    <span
      className={cn(
        "relative inline-block h-[1.5625rem] w-10 shrink-0 overflow-hidden rounded-[0.25rem]",
        virtual ? "bg-surface-1 shadow-[inset_0_0_0_1px_var(--color-border-strong)]" : "bg-[#2c2c2e]",
        state === "frozen" && "opacity-50",
        state === "closed" && "opacity-40"
      )}
      data-blooms={0}
      data-virtual={virtual ? "" : undefined}
      aria-hidden
    >
      <span className={cn("absolute left-[0.3125rem] top-[0.4375rem] h-[0.3125rem] w-[0.4375rem] rounded-[0.0625rem]", virtual ? "bg-border-strong" : "bg-white/35")} />
      <span className={cn("absolute bottom-[0.3125rem] left-[0.3125rem] h-px w-4", virtual ? "bg-border-strong" : "bg-white/30")} />
    </span>
  );
}

/** The legend beside a card face: department dot, short label, amount and share. */
export function CardSpendLegend({ spend, className }: { spend: Partial<Record<Department, number>>; className?: string }) {
  const shares = deptShares(spend);
  if (shares.length === 0) return <p className={cn("text-[0.8125rem] text-text-tertiary", className)}>No spend this cycle.</p>;
  return (
    <ul className={cn("flex flex-col", className)} aria-label="Spend by department">
      {shares.map((s) => (
        <li key={s.dept} className="flex items-center gap-3 border-b border-border py-2 text-[0.8125rem] last:border-b-0">
          <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: DEPT_COLOR[s.dept] }} aria-hidden />
          <span className="min-w-0 flex-1 truncate text-text-primary">{DEPARTMENT_SHORT[s.dept]}</span>
          <span className="tabular-nums text-text-primary">{money(s.amount)}</span>
          <span className="w-10 text-right tabular-nums text-text-tertiary">{Math.round(s.share * 100)}%</span>
        </li>
      ))}
    </ul>
  );
}

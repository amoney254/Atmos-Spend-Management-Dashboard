"use client";

import { useState } from "react";
import { cn, rem } from "@/lib/utils";

// One chart grammar for the whole app. Color meaning is fixed: ink = actual or
// paid, orange = this period or needs attention, lavender = scheduled or
// projected, green = matched, track grey = empty, red = negative values and
// errors only. Every chart carries visible labels or labeled rows, so no
// series is identified by color alone. Entrances run once per mount (CSS,
// gated on .js); data changes tween with transitions instead.

export const INK = "var(--color-text-primary)";
export const ORANGE = "var(--color-accent)";
export const LAVENDER = "var(--color-lavender)";
export const GREEN = "var(--color-positive)";
export const TRACK = "var(--color-track)";

// ---------- Legend ----------

/** Dot + label legend, for the top-right of a card. */
export function Legend({ items, className, onPhoto = false }: { items: { label: string; color: string }[]; className?: string; onPhoto?: boolean }) {
  return (
    <ul className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 text-[max(11px,0.75rem)]", onPhoto ? "text-white/85" : "text-text-secondary", className)}>
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: i.color }} aria-hidden />
          {i.label}
        </li>
      ))}
    </ul>
  );
}

// ---------- Capsule columns ----------

export type CapsuleState = "past" | "current" | "future";

export type CapsuleDatum = {
  key: string;
  /** Under the column ("Oct 12", "Mon"). */
  label: string;
  value: number;
  state: CapsuleState;
  /** Above the column, 11px grey. */
  valueLabel?: string;
  /** Tooltip: line 1 date range + tag, line 2 amount, then grey facts. */
  tooltip?: { title: string; tag?: string; amount: string; fact?: string; facts?: string[] };
  /** A soft band behind the column (e.g. a season); neighbors with the same band join up. */
  band?: { color: string; label: string };
};

const FILL: Record<CapsuleState, string> = { past: INK, current: ORANGE, future: LAVENDER };

/**
 * Capsule columns: each column is a full-height track capsule with a filled
 * capsule rising from the bottom. Past = ink, current = orange with a white
 * dot and a "Today" pill, future = lavender. `glass` draws them for a photo
 * tile: translucent white tracks, solid white fills, white/70 labels.
 */
export function CapsuleColumns({
  data,
  height = 168,
  max,
  glass = false,
  ariaLabel,
  className,
  columnWidth = 28,
  showValues = true,
  todayLabel = "Today",
}: {
  data: CapsuleDatum[];
  height?: number;
  max?: number;
  glass?: boolean;
  ariaLabel: string;
  className?: string;
  columnWidth?: number;
  showValues?: boolean;
  todayLabel?: string;
}) {
  const [hover, setHover] = useState<string | null>(null);
  const top = Math.max(max ?? 0, ...data.map((d) => d.value), 1);
  // Dense series (e.g. 90 days) get thin gaps, no value labels and a label every few columns.
  const dense = data.length > 16;
  const labelEvery = Math.max(1, Math.ceil(data.length / 12));
  const hovered = data.find((d) => d.key === hover);

  return (
    <div className={cn("relative", className)}>
      <div role="img" aria-label={ariaLabel} className={cn("flex items-end justify-between", dense ? "gap-[0.1875rem]" : "gap-1.5")} onMouseLeave={() => setHover(null)}>
        {data.map((d, i) => {
          const share = Math.max(0, Math.min(1, d.value / top));
          const dim = hover !== null && hover !== d.key;
          return (
            <div
              key={d.key}
              tabIndex={d.tooltip ? 0 : -1}
              onMouseEnter={() => setHover(d.key)}
              onFocus={() => setHover(d.key)}
              onBlur={() => setHover(null)}
              className={cn("group relative flex min-w-0 flex-1 flex-col items-center gap-2 outline-none [&>*:not([data-band-fill])]:transition-opacity [&>*:not([data-band-fill])]:duration-150", dim && "[&>*:not([data-band-fill])]:opacity-50")}
              data-state={d.state}
              data-band={d.band?.label}
            >
              {d.band && (
                <span
                  aria-hidden
                  data-band-fill=""
                  className={cn("pointer-events-none absolute -bottom-1 top-[2.125rem] -z-0", dense ? "-left-[0.0938rem] -right-[0.0938rem]" : "-left-[0.1875rem] -right-[0.1875rem]", data[i - 1]?.band?.label !== d.band.label && "rounded-l-[0.75rem]", data[i + 1]?.band?.label !== d.band.label && "rounded-r-[0.75rem]")}
                  style={{ backgroundColor: d.band.color }}
                />
              )}
              <div className="relative flex h-[2.375rem] flex-col items-center justify-end gap-1">
                {d.state === "current" && (
                  <span className={cn("whitespace-nowrap rounded-full px-2 py-[1px] text-[max(11px,0.6875rem)] font-medium", glass ? "bg-white text-text-primary" : "bg-accent-tint text-accent-ink")}>{todayLabel}</span>
                )}
                {showValues && !dense && d.valueLabel && <span className={cn("whitespace-nowrap text-[max(11px,0.6875rem)] tabular-nums", data.length > 6 && "max-sm:hidden", glass ? "text-white/80" : "text-text-tertiary")}>{d.valueLabel}</span>}
              </div>
              <div
                className={cn("relative overflow-hidden rounded-full", glass ? "glass-capsule" : d.band ? "bg-white/70" : "bg-track", "group-focus-visible:ring-2 group-focus-visible:ring-text-primary/30")}
                style={{ height: rem(height), width: "100%", maxWidth: rem(columnWidth) }}
              >
                <div
                  className="capsule-fill absolute inset-x-0 bottom-0 h-full rounded-full"
                  style={{
                    backgroundColor: glass ? "#fff" : FILL[d.state],
                    ["--y" as string]: `${(1 - share) * 100}%`,
                    ["--i" as string]: i,
                  }}
                >
                  {d.state === "current" && share > 0 && <span className="absolute left-1/2 top-[0.3125rem] h-[0.375rem] w-[0.375rem] -translate-x-1/2 rounded-full bg-white" style={glass ? { backgroundColor: "var(--color-accent)" } : undefined} />}
                </div>
              </div>
              <span className={cn("relative whitespace-nowrap text-[max(11px,0.6875rem)] tabular-nums", data.length > 6 && i % 2 === 1 && d.state !== "current" && "max-sm:invisible",
                  dense && i % labelEvery !== 0 && i !== data.length - 1 && "invisible", glass ? "text-white/70" : "text-text-tertiary", d.state === "current" && !glass && "font-medium text-text-primary")}>{d.label}</span>
            </div>
          );
        })}
      </div>
      {hovered?.tooltip && <ChartTooltip key={hovered.key} index={data.indexOf(hovered)} count={data.length} tooltip={hovered.tooltip} />}
      <ul className="sr-only">
        {data.map((d) => (
          <li key={d.key}>
            {d.label}: {d.tooltip?.amount ?? d.valueLabel ?? d.value}
            {d.state === "current" ? ` (${todayLabel})` : ""}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ChartTooltip({ index, count, tooltip }: { index: number; count: number; tooltip: NonNullable<CapsuleDatum["tooltip"]> }) {
  const center = ((index + 0.5) / count) * 100;
  const align = center < 20 ? "0%" : center > 80 ? "-100%" : "-50%";
  return (
    <div
      className="chart-tooltip pointer-events-none absolute bottom-full z-20 mb-2 w-max max-w-[15rem] rounded-[0.875rem] bg-surface-elevated px-3.5 py-3 text-left shadow-pop"
      style={{ left: `${center}%`, ["--tx" as string]: align }}
      role="tooltip"
    >
      <p className="flex items-center gap-2 text-[max(11px,0.75rem)] text-text-secondary">
        {tooltip.title}
        {tooltip.tag && <span className="rounded-full bg-surface-2 px-1.5 text-[max(11px,0.6875rem)] text-text-secondary">{tooltip.tag}</span>}
      </p>
      <p className="mt-0.5 text-[1.0625rem] font-medium tabular-nums tracking-[-0.01em] text-text-primary">{tooltip.amount}</p>
      {tooltip.fact && <p className="mt-0.5 text-[max(11px,0.75rem)] text-text-tertiary">{tooltip.fact}</p>}
      {tooltip.facts?.map((f) => (
        <p key={f} className="mt-0.5 text-[max(11px,0.75rem)] text-text-tertiary">
          {f}
        </p>
      ))}
    </div>
  );
}

// ---------- Dot grid ----------

export type DotGroup = { key: string; label: string; amount: string; dots: number; color: string };

/**
 * Dot grid: one dot stands for a stated amount ("Each dot is about $4k").
 * 7px dots, 4px gaps, colored by state; amount and a grey label under each group.
 */
export function DotGrid({ groups, rows = 6, unitNote, ariaLabel, className }: { groups: DotGroup[]; rows?: number; unitNote?: string; ariaLabel: string; className?: string }) {
  // Each group's first column, so dots enter column by column across the whole grid.
  const starts = groups.reduce<number[]>((acc, g, i) => [...acc, i === 0 ? 0 : acc[i - 1] + Math.max(1, Math.ceil(groups[i - 1].dots / rows))], []);
  return (
    <div className={className}>
      <div role="img" aria-label={ariaLabel} className="flex flex-wrap items-end gap-x-6 gap-y-5">
        {groups.map((g, gi) => {
          const start = starts[gi];
          return (
            <div key={g.key} className="flex min-w-0 flex-col gap-2.5">
              <div className="grid grid-flow-col gap-1" style={{ gridTemplateRows: `repeat(${rows}, 0.4375rem)`, gridAutoColumns: "0.4375rem" }}>
                {Array.from({ length: Math.max(g.dots, 1) }, (_, i) => (
                  <span
                    key={i}
                    className="dot-in h-[0.4375rem] w-[0.4375rem] rounded-full"
                    style={{ backgroundColor: g.dots === 0 ? TRACK : g.color, ["--c" as string]: start + Math.floor(i / rows) }}
                  />
                ))}
              </div>
              <div>
                <p className="text-[0.875rem] font-medium tabular-nums text-text-primary">{g.amount}</p>
                <p className="text-[max(11px,0.75rem)] text-text-tertiary">{g.label}</p>
              </div>
            </div>
          );
        })}
      </div>
      {unitNote && <p className="mt-4 text-[max(11px,0.75rem)] text-text-tertiary">{unitNote}</p>}
    </div>
  );
}

// ---------- Dot-column histogram ----------

export type DotColumn = { key: string; dots: number; projected?: boolean; label?: string; title?: string };

/** Small stacked dots per day: ink for actual, lavender for projected. */
export function DotHistogram({ columns, maxDots, ariaLabel, className, dot = 5, gap = 3 }: { columns: DotColumn[]; maxDots?: number; ariaLabel: string; className?: string; dot?: number; gap?: number }) {
  const top = Math.max(maxDots ?? 0, ...columns.map((c) => c.dots), 1);
  const height = top * dot + (top - 1) * gap;
  return (
    <div className={className}>
      <div role="img" aria-label={ariaLabel} className="flex items-end justify-between" style={{ height: rem(height) }}>
        {columns.map((c, ci) => (
          <div key={c.key} className="flex flex-col-reverse" style={{ gap: rem(gap) }} title={c.title}>
            {Array.from({ length: c.dots }, (_, i) => (
              <span key={i} className="dot-in rounded-full" style={{ width: rem(dot), height: rem(dot), backgroundColor: c.projected ? LAVENDER : INK, ["--c" as string]: ci }} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------- Lollipop ----------

export type LollipopPoint = { key: string; value: number; late: boolean; label: string; detail?: string; /** Overrides the ink / orange coloring (e.g. an urgency color). */ color?: string };

/**
 * Lollipop: 1.5px stems with 8px heads, ink on time and orange late, a dashed
 * reference line with its label, and an ink pill label on the selected point.
 */
export function Lollipop({
  points,
  reference,
  referenceLabel,
  height = 180,
  unit = "days",
  ariaLabel,
  className,
}: {
  points: LollipopPoint[];
  reference?: number;
  referenceLabel?: string;
  height?: number;
  unit?: string;
  ariaLabel: string;
  className?: string;
}) {
  const [selected, setSelected] = useState<string | null>(points.length ? points[points.length - 1].key : null);
  const top = Math.max(reference ?? 0, ...points.map((p) => p.value), 1) * 1.15;
  const y = (v: number) => (1 - v / top) * height;
  return (
    <div className={cn("relative", className)}>
      <div role="img" aria-label={ariaLabel} className="relative" style={{ height: rem(height) }}>
        {reference !== undefined && (
          <div className="absolute inset-x-0 border-t border-dashed border-text-tertiary/60" style={{ top: rem(y(reference)) }}>
            {referenceLabel && <span className="absolute -top-[1.125rem] left-0 bg-surface-1 pr-1.5 text-[max(11px,0.6875rem)] text-text-tertiary">{referenceLabel}</span>}
          </div>
        )}
        <div className="absolute inset-0 flex items-end justify-between px-1">
          {points.map((p, i) => {
            const isSel = p.key === selected;
            const color = p.color ?? (p.late ? ORANGE : INK);
            return (
              <button
                key={p.key}
                type="button"
                onMouseEnter={() => setSelected(p.key)}
                onFocus={() => setSelected(p.key)}
                aria-label={`${p.label}: ${p.value} ${unit}${p.late ? ", late" : ""}`}
                className="relative flex h-full w-4 flex-col items-center justify-end outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30"
              >
                <span className="stem-in absolute bottom-0 w-[0.0938rem]" style={{ height: rem(height - y(p.value)), backgroundColor: color, ["--i" as string]: i }} />
                <span className="head-in absolute h-2 w-2 rounded-full" style={{ bottom: rem(height - y(p.value) - 4), backgroundColor: color, ["--i" as string]: i }} />
                {isSel && (
                  <span className="absolute z-10 -translate-y-full whitespace-nowrap rounded-full bg-text-primary px-2 py-0.5 text-[max(11px,0.6875rem)] font-medium tabular-nums text-white" style={{ bottom: height - y(p.value) + 10 }}>
                    {p.value} {unit}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
      <div className="mt-2 flex justify-between px-1 text-[max(11px,0.6875rem)] text-text-tertiary">
        <span>{points[0]?.label}</span>
        <span>{points[points.length - 1]?.label}</span>
      </div>
      {selected && (() => {
        const p = points.find((x) => x.key === selected);
        return p?.detail ? <p className="mt-2 text-[max(11px,0.75rem)] text-text-secondary">{p.detail}</p> : null;
      })()}
    </div>
  );
}

// ---------- Segment bar ----------

export type Segment = { key: string; label: string; value: number; color: string; amount: string };

/** Segment bar: 14px rounded segments with 4px gaps, then rows of dot, label, amount and %. */
export function SegmentBar({ segments, ariaLabel, className, rows = true, compact = false }: { segments: Segment[]; ariaLabel: string; className?: string; rows?: boolean; compact?: boolean }) {
  const total = segments.reduce((s, x) => s + Math.max(0, x.value), 0);
  const pct = (v: number) => (total > 0 ? (v / total) * 100 : 0);
  return (
    <div className={className}>
      <div role="img" aria-label={ariaLabel} className="flex h-3.5 w-full gap-1">
        {total === 0 ? (
          <span className="h-full w-full rounded-full bg-track" />
        ) : (
          segments
            .filter((s) => s.value > 0)
            .map((s, i) => <span key={s.key} className="seg-grow h-full min-w-[0.25rem] rounded-full transition-[width] duration-500" style={{ width: `${pct(s.value)}%`, backgroundColor: s.color, ["--i" as string]: i }} />)
        )}
      </div>
      {rows && (
        <ul className={cn("flex flex-col", compact ? "mt-3" : "mt-5")}>
          {segments.map((s) => (
            <li key={s.key} className={cn("flex items-center gap-3 border-b border-border text-[0.8125rem] last:border-b-0", compact ? "py-1.5" : "py-2.5")}>
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: s.color }} aria-hidden />
              <span className="min-w-0 flex-1 truncate text-text-primary">{s.label}</span>
              <span className="tabular-nums text-text-primary">{s.amount}</span>
              <span className="w-11 text-right tabular-nums text-text-tertiary">{Math.round(pct(s.value))}%</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

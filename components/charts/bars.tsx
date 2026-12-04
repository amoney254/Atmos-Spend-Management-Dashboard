"use client";

import { useEffect, useId, useRef, useState, type RefObject } from "react";
import { cn } from "@/lib/utils";
import { barRadius, gridlines, stackSpans, compactMoney } from "@/lib/logic/bar-geometry";
import type { CapsuleDatum } from "./grammar";

// Update 4 bar rules, for every stacked or segmented bar in the app:
// 1. One shape per bar: a clipPath of one rounded rect, segments as plain rects inside.
// 2. r = min(0.375rem, thickness / 2, length / 2).
// 3. Non-zero segments are at least 2px; zero draws nothing.
// 4. No grey background tracks.
// 5. A partial period is its real bar at 55% opacity with a grey pill above.

/** Fallback size before the first measurement (server render, jsdom). */
const FALLBACK = { w: 640, h: 200 };

/** An element's size in px, kept current with a ResizeObserver. */
export function useSize(ref: RefObject<HTMLElement | null>, fallback = FALLBACK): { w: number; h: number; measured: boolean } {
  const [size, setSize] = useState({ ...fallback, measured: false });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof ResizeObserver === "undefined") {
      // jsdom: lay out at the fallback size so the bars render.
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time fallback
      setSize((s) => ({ ...s, measured: true }));
      return;
    }
    const measure = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0) setSize({ w: r.width, h: r.height, measured: true });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return size;
}

/** Root px per rem, read once per render (16 in jsdom and on the server). */
function remPx(): number {
  if (typeof window === "undefined") return 16;
  const px = parseFloat(getComputedStyle(document.documentElement).fontSize);
  return Number.isFinite(px) && px > 0 ? px : 16;
}

export type BarSegment = { value: number; color: string };

/**
 * One stacked bar inside an <svg>. Vertical bars stack from the baseline up
 * (first segment lowest); horizontal bars from the left. The clip is the
 * bar's only rounded shape; each segment is a plain rect running from its
 * start to the bar's far end, drawn in order, so joins are flat and seamless.
 * `grow` animates the clip from the baseline, so the bar rises as one shape.
 */
export function StackedBar({ x, y, width, height, segments, orientation = "vertical", grow = true, index = 0, maxRadius, className, opacity }: { x: number; y: number; width: number; height: number; segments: BarSegment[]; orientation?: "vertical" | "horizontal"; grow?: boolean; index?: number; maxRadius?: number; className?: string; opacity?: number }) {
  const id = useId().replace(/:/g, "");
  const vertical = orientation === "vertical";
  const length = vertical ? height : width;
  const thickness = vertical ? width : height;
  const spans = stackSpans(segments.map((s) => s.value), length);
  if (!spans.length) return null;
  const r = barRadius(thickness, length, maxRadius ?? 0.375 * remPx());
  return (
    <g className={cn("bar", className)} data-bar="" style={{ opacity, ["--i" as string]: index }}>
      <clipPath id={`bar-${id}`}>
        <rect className={cn(grow && (vertical ? "bar-grow-v" : "bar-grow-h"))} x={x} y={y} width={width} height={height} rx={r} ry={r} data-radius={r} style={{ ["--base" as string]: `${y + height}px`, ["--x0" as string]: `${x}px` }} />
      </clipPath>
      <g clipPath={`url(#bar-${id})`}>
        {spans.map((s) => {
          const color = segments[s.index].color;
          // Each rect runs to the far end; the next segment paints over it from its start.
          return vertical ? (
            <rect key={s.index} x={x} y={y} width={width} height={height - s.start} fill={color} data-start={s.start} data-length={s.length} data-segment={s.index} />
          ) : (
            <rect key={s.index} x={x + s.start} y={y} width={width - s.start} height={height} fill={color} data-start={s.start} data-length={s.length} data-segment={s.index} />
          );
        })}
      </g>
    </g>
  );
}

/** A horizontal stacked bar filling `fraction` of its row's width (rank lists, split bars). */
export function HBar({ segments, fraction = 1, thicknessRem = 0.5, className, ariaLabel, grow = true, index = 0 }: { segments: BarSegment[]; fraction?: number; thicknessRem?: number; className?: string; ariaLabel?: string; grow?: boolean; index?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const { w, measured } = useSize(ref, { w: 320, h: 8 });
  const h = thicknessRem * remPx();
  const len = Math.max(0, Math.min(1, fraction)) * w;
  const total = segments.reduce((s, x) => s + Math.max(0, x.value), 0);
  return (
    <div ref={ref} className={cn("w-full", className)} style={{ height: `${thicknessRem}rem` }} role={ariaLabel ? "img" : undefined} aria-label={ariaLabel} data-hbar="" data-fraction={fraction}>
      {measured && total > 0 && len > 0 && (
        <svg width={w} height={h} className="block overflow-visible" aria-hidden>
          <StackedBar x={0} y={0} width={Math.max(len, 2)} height={h} segments={segments} orientation="horizontal" grow={grow} index={index} />
        </svg>
      )}
    </div>
  );
}

// ---------- Column chart ----------

export type ColumnDatum = {
  key: string;
  /** Under the column; empty to leave the slot unlabeled. */
  label: string;
  segments: BarSegment[];
  /** A partial period: 55% opacity and a grey pill above. */
  current?: boolean;
  currentLabel?: string;
  /** Exposed as data-state on the column ("past", "current", "future"). */
  state?: string;
  /** 11px grey value above the column (capsule charts without gridlines). */
  valueLabel?: string;
  band?: { color: string; label: string };
  tooltip?: NonNullable<CapsuleDatum["tooltip"]>;
};

/**
 * Stacked columns, one shape each, on an optional quiet scale (three
 * hairline gridlines at nice values, compact labels at the left, a solid
 * baseline). No tracks. Each column has a full-height hit area; the hovered
 * column stays full and the rest dim to 40%. ←/→ move between columns when
 * the chart has focus. Columns grow from the baseline as one shape.
 */
export function ColumnChart({
  data,
  heightRem = 12,
  ariaLabel,
  className,
  scale = false,
  scaleGutterRem = 2.75,
  glass = false,
  maxColumnRem,
  max,
  gap = 0.4,
  onActive,
  formatTick = compactMoney,
}: {
  data: ColumnDatum[];
  heightRem?: number;
  ariaLabel: string;
  className?: string;
  /** Gridlines and tick labels. */
  scale?: boolean;
  /** Width reserved for scale labels, in rem. */
  scaleGutterRem?: number;
  /** On a photo tile: white bars and labels. */
  glass?: boolean;
  /** Cap on column width (rem). */
  maxColumnRem?: number;
  max?: number;
  /** Gap between columns as a share of a column. */
  gap?: number;
  onActive?: (index: number | null) => void;
  formatTick?: (v: number) => string;
}) {
  const plotRef = useRef<HTMLDivElement>(null);
  const { w, h, measured } = useSize(plotRef, { w: 640, h: heightRem * 16 });
  const [active, setActiveState] = useState<number | null>(null);
  const setActive = (i: number | null) => {
    setActiveState(i);
    onActive?.(i);
  };
  const px = remPx();
  const n = data.length;
  const totals = data.map((d) => d.segments.reduce((s, x) => s + Math.max(0, x.value), 0));
  const dataMax = Math.max(max ?? 0, ...totals, 0);
  const ticks = scale ? gridlines(dataMax) : [];
  const top = scale ? ticks[ticks.length - 1] : Math.max(dataMax, 1);
  const gutter = scale ? scaleGutterRem * px : 0;
  const headroom = 1.75 * px; // room for the pill and value labels above the tallest column
  const plotW = Math.max(0, w - gutter);
  const plotH = Math.max(0, h - headroom);
  const slot = n ? plotW / n : 0;
  const colW = Math.min(slot / (1 + gap), maxColumnRem ? maxColumnRem * px : Infinity);
  const base = h;
  const yOf = (v: number) => base - (v / top) * plotH;
  const centerX = (i: number) => gutter + slot * (i + 0.5);
  const hovered = active !== null ? data[active] : null;
  const pct = (x: number) => `${(x / (w || 1)) * 100}%`;

  // Season bands: contiguous columns with the same band join into one rounded rect.
  const bands: { from: number; to: number; color: string; label: string }[] = [];
  data.forEach((d, i) => {
    if (!d.band) return;
    const last = bands[bands.length - 1];
    if (last && last.label === d.band.label && last.to === i - 1) last.to = i;
    else bands.push({ from: i, to: i, color: d.band.color, label: d.band.label });
  });

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    e.stopPropagation();
    const at = active ?? n - 1;
    setActive(Math.max(0, Math.min(n - 1, at + (e.key === "ArrowRight" ? 1 : -1))));
  }

  return (
    <div className={cn("relative", className)} data-column-chart="">
      <div
        ref={plotRef}
        role="img"
        aria-label={ariaLabel}
        tabIndex={0}
        onKeyDown={onKeyDown}
        onFocus={() => active === null && setActive(n - 1)}
        onBlur={() => setActive(null)}
        onMouseLeave={() => setActive(null)}
        className="relative rounded-[0.5rem] outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30"
        style={{ height: `${heightRem}rem` }}
      >
        {measured && <svg width={w} height={h} className="absolute inset-0 block overflow-visible" aria-hidden>
          {bands.map((b) => {
            const x0 = gutter + slot * b.from + 1;
            const x1 = gutter + slot * (b.to + 1) - 1;
            return <rect key={`${b.label}-${b.from}`} x={x0} y={headroom * 0.35} width={Math.max(0, x1 - x0)} height={base - headroom * 0.35} rx={0.75 * px} fill={b.color} data-band={b.label} />;
          })}
          {ticks.map((t, i) => (
            <line key={t} x1={gutter} x2={w} y1={Math.round(yOf(t)) + 0.5} y2={Math.round(yOf(t)) + 0.5} className={i === 0 ? "chart-baseline" : "chart-grid"} data-gridline={t} />
          ))}
          {data.map((d, i) => {
            const total = totals[i];
            if (total <= 0) return null;
            const barH = Math.max(2, (total / top) * plotH);
            const x = centerX(i) - colW / 2;
            const opacity = active === null ? (d.current ? 0.55 : 1) : active === i ? 1 : 0.4;
            return <StackedBar key={d.key} x={x} y={base - barH} width={colW} height={barH} grow={false} segments={glass ? d.segments.map((s) => ({ ...s, color: "#fff" })) : d.segments} index={i} opacity={opacity} className="bar-dim" />;
          })}
        </svg>}
        {measured && ticks.map((t) => (
          <span key={t} className={cn("pointer-events-none absolute left-0 -translate-y-1/2 text-[0.8125rem] leading-none tabular-nums", glass ? "text-white/70" : "text-text-tertiary")} style={{ top: `${(yOf(t) / (h || 1)) * 100}%` }} data-tick="">
            {formatTick(t)}
          </span>
        ))}
        {measured && data.map((d, i) => {
          const total = totals[i];
          const barTop = total > 0 ? base - Math.max(2, (total / top) * plotH) : base;
          if (!d.current && !d.valueLabel) return null;
          return (
            <span key={d.key} className="pointer-events-none absolute flex -translate-x-1/2 -translate-y-full flex-col items-center gap-1 pb-1.5" style={{ left: pct(centerX(i)), top: `${(barTop / (h || 1)) * 100}%` }}>
              {d.current && <span className={cn("whitespace-nowrap rounded-full px-2 py-[0.0625rem] text-[0.8125rem] font-medium", glass ? "bg-white text-text-primary" : "bg-surface-2 text-text-secondary")} data-current-pill="">{d.currentLabel ?? "Today"}</span>}
              {!d.current && d.valueLabel && <span className={cn("whitespace-nowrap text-[0.8125rem] tabular-nums transition-opacity duration-150", n > 6 && "max-sm:hidden", glass ? "text-white/80" : "text-text-tertiary", active !== null && active !== i && "opacity-40")}>{d.valueLabel}</span>}
            </span>
          );
        })}
        {/* CSS resolves the rem gutter and equal slots without reading browser
            measurements during hydration. Keep this gutter in sync with the SVG. */}
        <div className="absolute inset-y-0 right-0 grid" style={{ left: scale ? `${scaleGutterRem}rem` : 0, gridTemplateColumns: `repeat(${Math.max(n, 1)}, minmax(0, 1fr))` }}>
          {data.map((d, i) => (
            <span key={d.key} onMouseEnter={() => setActive(i)} data-hit={d.key} data-active={active === i || undefined} data-state={d.state ?? (d.current ? "current" : "past")} />
          ))}
        </div>
      </div>
      <div className="relative mt-2 h-4" aria-hidden>
        {measured && data.map((d, i) =>
          d.label ? (
            <span key={d.key} className={cn("absolute -translate-x-1/2 whitespace-nowrap text-[0.8125rem] leading-4 tabular-nums", glass ? "text-white/70" : "text-text-tertiary", d.current && !glass && "font-medium text-text-primary")} style={{ left: pct(centerX(i)) }} data-xlabel="">
              {d.label}
            </span>
          ) : null
        )}
      </div>
      {hovered?.tooltip && <SideTooltip key={hovered.key} tooltip={hovered.tooltip} x={centerX(active!)} half={colW / 2 + 0.5 * px} width={w} />}
      <ul className="sr-only">
        {data.map((d) => (
          <li key={d.key}>
            {d.tooltip?.title ?? d.label}: {d.tooltip?.amount ?? d.valueLabel}
            {d.tooltip?.facts ? ` (${d.tooltip.facts.join("; ")})` : d.tooltip?.fact ? ` (${d.tooltip.fact})` : ""}
            {d.current ? ` (${d.currentLabel ?? "Today"})` : ""}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * The column tooltip: a white card beside the hovered column at the top of
 * the plot (to its right, or its left past 60% of the width), so it stays
 * inside clipped containers like the spend carousel.
 */
function SideTooltip({ tooltip, x, half, width }: { tooltip: NonNullable<CapsuleDatum["tooltip"]>; x: number; half: number; width: number }) {
  const right = x < width * 0.6;
  return (
    <div
      className="chart-tooltip pointer-events-none absolute top-0 z-20 w-max max-w-[15rem] rounded-[0.875rem] bg-surface-elevated px-3.5 py-3 text-left shadow-pop"
      style={{ left: `${x + (right ? half : -half)}px`, ["--tx" as string]: right ? "0%" : "-100%" }}
      role="tooltip"
      data-testid="chart-tooltip"
    >
      <p className="flex items-center gap-2 text-[0.8125rem] text-text-secondary">
        {tooltip.title}
        {tooltip.tag && <span className="rounded-full bg-surface-2 px-1.5 text-[0.8125rem] text-text-secondary">{tooltip.tag}</span>}
      </p>
      <p className="mt-0.5 text-[1.0625rem] font-medium tabular-nums tracking-[-0.01em] text-text-primary">{tooltip.amount}</p>
      {tooltip.fact && <p className="mt-0.5 text-[0.8125rem] text-text-tertiary">{tooltip.fact}</p>}
      {tooltip.facts?.map((f) => (
        <p key={f} className="mt-0.5 text-[0.8125rem] text-text-tertiary">
          {f}
        </p>
      ))}
    </div>
  );
}

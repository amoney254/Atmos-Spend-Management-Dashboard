"use client";

import { useState } from "react";
import { linearRegression } from "@/lib/chart-utils";
import { gradientAt } from "@/lib/chart-colors";
import { cn, rem } from "@/lib/utils";

// Copilot-style "actual vs. its own trend" sparkline: a dotted linear
// regression line as the baseline, with the actual series colored per
// segment by how far it deviates from that baseline (green = outperforming,
// red = underperforming) rather than a single start-to-end or
// exceptions-derived color. `betterWhen: "lower"` inverts the scale for
// cost metrics, where sitting above the trend is the worse side.

const DEVIATION_CLAMP = 0.1; // ±10% deviation maps to the full red/green ends

function deviationAt(actual: number[], trendLine: number[], i: number): number {
  const trendVal = trendLine[i];
  if (trendVal === 0) return 0;
  return (actual[i] - trendVal) / trendVal;
}

function colorForDeviation(raw: number, betterWhen: "higher" | "lower" = "higher"): string {
  const deviation = betterWhen === "lower" ? -raw : raw;
  const clamped = Math.max(-DEVIATION_CLAMP, Math.min(DEVIATION_CLAMP, deviation));
  const position = (clamped + DEVIATION_CLAMP) / (DEVIATION_CLAMP * 2);
  return gradientAt(position, "worse-to-better");
}

type HoverInfo = { x: number; y: number };

export type SparklineRow = { label: string; value: string };

export function TrendSparkline({
  data,
  width = 90,
  height = 26,
  label,
  valueFormatter = (v: number) => v.toLocaleString(),
  className,
  betterWhen = "higher",
  projectedLast = false,
  rows,
  periodLabel = "over the period",
  mode = "trend",
  reference,
  referenceLabel = "reference",
  monochrome = false,
}: {
  data: number[];
  width?: number;
  height?: number;
  /** Shown as the tooltip's title — typically the property/entity name. */
  label?: string;
  valueFormatter?: (v: number) => string;
  className?: string;
  /** "lower" for costs: above-trend segments are red, below-trend green. */
  betterWhen?: "higher" | "lower";
  /** Draw the final segment dashed: the last point is a projection. */
  projectedLast?: boolean;
  /** Tooltip rows shown in place of "Current". */
  rows?: SparklineRow[];
  periodLabel?: string;
  /** "trend": compare to the series' own regression line. "pace": compare to `reference` point by point (e.g. last month's cumulative spend on the same days). */
  mode?: "trend" | "pace";
  /** Pace mode: the dotted reference series, same length as `data`. */
  reference?: number[];
  /** Pace mode: what the reference is, for the tooltip ("September pace"). */
  referenceLabel?: string;
  monochrome?: boolean;
}) {
  const [hover, setHover] = useState<HoverInfo | null>(null);

  if (data.length < 2) return null;

  const pace = mode === "pace" && !!reference && reference.length === data.length;
  const { trendLine } = pace ? { trendLine: reference! } : linearRegression(data);
  const lastIndex = data.length - 1;

  const min = Math.min(...data, ...trendLine);
  const max = Math.max(...data, ...trendLine);
  const range = max - min || 1;
  const padding = 2;

  function toXY(value: number, i: number): [number, number] {
    const x = (i / (data.length - 1)) * (width - padding * 2) + padding;
    const y = height - padding - ((value - min) / range) * (height - padding * 2);
    return [x, y];
  }

  const actualPoints = data.map((v, i) => toXY(v, i));
  const trendPoints = trendLine.map((v, i) => toXY(v, i));
  const trendPath = trendPoints.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(2)},${y.toFixed(2)}`).join(" ");

  const lastDeviation = deviationAt(data, trendLine, lastIndex);
  const lastColor = monochrome ? "var(--color-text-primary)" : colorForDeviation(lastDeviation, betterWhen);
  const lastIsBetter = betterWhen === "lower" ? lastDeviation <= 0 : lastDeviation >= 0;
  const overallGrowthPct = trendLine[0] !== 0 ? ((trendLine[lastIndex] - trendLine[0]) / Math.abs(trendLine[0])) * 100 : 0;

  // Viewport (not container-relative) coordinates and `fixed` positioning
  // below — this sparkline commonly sits inside a horizontally-scrollable
  // table (overflow-x-auto implicitly clips overflow-y too), so an
  // absolutely-positioned tooltip anchored to the sparkline's own container
  // gets clipped for rows near the top of that scroll area. `fixed`
  // escapes that clipping context entirely.
  function handleMove(e: React.MouseEvent) {
    setHover({ x: e.clientX, y: e.clientY });
  }

  return (
    <div className={cn("relative inline-block", className)} onMouseMove={handleMove} onMouseLeave={() => setHover(null)}>
      <svg viewBox={`0 0 ${width} ${height}`} style={{ width: rem(width), height: rem(height) }} className="overflow-visible">
        <path
          d={trendPath}
          fill="none"
          stroke="var(--color-text-tertiary)"
          strokeWidth={1}
          strokeDasharray={pace ? "1.5 2.5" : "3 3"}
          strokeOpacity={0.6}
          data-testid={pace ? "sparkline-reference" : "sparkline-trend"}
        />
        {actualPoints.slice(0, -1).map(([x1, y1], i) => {
          const [x2, y2] = actualPoints[i + 1];
          const segDeviation = (deviationAt(data, trendLine, i) + deviationAt(data, trendLine, i + 1)) / 2;
          const projected = projectedLast && i === lastIndex - 1;
          return (
            <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={monochrome ? "var(--color-text-primary)" : colorForDeviation(segDeviation, betterWhen)} strokeWidth={1.75} strokeLinecap="round" strokeDasharray={projected ? "2 2.5" : undefined} data-projected={projected || undefined} />
          );
        })}
        <circle cx={actualPoints[lastIndex][0]} cy={actualPoints[lastIndex][1]} r={2} fill={lastColor} data-testid="sparkline-last" data-tone={lastIsBetter ? "better" : "worse"} />
      </svg>

      {hover && (
        <div
          className="pointer-events-none fixed z-40 -translate-x-1/2 -translate-y-full animate-fade-in whitespace-nowrap rounded-[0.875rem] bg-surface-elevated px-3 py-2.5 text-[max(11px,0.75rem)] shadow-pop"
          style={{ left: hover.x, top: hover.y - 8 }}
        >
          {label && <p className="mb-1 font-medium text-text-primary">{label}</p>}
          {(rows ?? [{ label: "Current", value: valueFormatter(data[lastIndex]) }]).map((r) => (
            <p key={r.label} className="text-text-secondary">
              {r.label} <span className="tabular-nums text-text-primary">{r.value}</span>
            </p>
          ))}
          {pace ? (
            <p className={lastIsBetter ? "text-positive" : "text-negative"}>
              {lastDeviation >= 0 ? "+" : ""}
              {(lastDeviation * 100).toFixed(1)}% vs {referenceLabel}
            </p>
          ) : (
            <>
              <p className="text-text-secondary">
                Trend <span className="tabular-nums text-text-primary">{valueFormatter(Math.round(trendLine[lastIndex]))}</span>
              </p>
              <p className={lastIsBetter ? "text-positive" : "text-negative"}>
                {lastDeviation >= 0 ? "+" : ""}
                {(lastDeviation * 100).toFixed(1)}% vs trend · {lastDeviation >= 0 ? "above" : "below"} trend
              </p>
              <p className="text-text-tertiary">
                {overallGrowthPct >= 0 ? "+" : ""}
                {overallGrowthPct.toFixed(1)}% {periodLabel}
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}

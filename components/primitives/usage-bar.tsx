import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";
import { gradientAt } from "@/lib/chart-colors";
import { formatCurrency } from "@/lib/format";

// Green at 0% of the limit, amber at 50%, red at 100% — the same scale the
// trend sparklines use (lib/chart-colors.ts gradientAt).
const GRADIENT = `linear-gradient(to right, ${gradientAt(1, "worse-to-better")} 0%, ${gradientAt(0.5, "worse-to-better")} 50%, ${gradientAt(0, "worse-to-better")} 100%)`;

export type UsageTone = "secondary" | "warning" | "negative";

/** Percent label color: secondary below 70%, warning 70–90%, negative above 90%. */
export function usageTone(pct: number): UsageTone {
  if (pct > 90) return "negative";
  if (pct >= 70) return "warning";
  return "secondary";
}

/**
 * Fill style for a bar. The gradient is sized to the whole track
 * (background-size = 100 / fill% × 100%), so the end of the fill always
 * shows the color for that utilization.
 */
export function usageFillStyle(used: number, limit: number): CSSProperties {
  const ratio = limit > 0 ? Math.max(0, used) / limit : used > 0 ? Infinity : 0;
  if (ratio > 1) return { width: "100%" };
  const fill = ratio * 100;
  return {
    width: `${fill}%`,
    backgroundImage: GRADIENT,
    backgroundSize: fill > 0 ? `${(100 / fill) * 100}% 100%` : "100% 100%",
    backgroundPosition: "left",
    backgroundRepeat: "no-repeat",
  };
}

const TONE_CLASS: Record<UsageTone, string> = { secondary: "text-text-secondary", warning: "text-warning", negative: "text-negative" };

export function UsageBar({
  used,
  limit,
  size = "md",
  showLabel = false,
  format = (v) => formatCurrency(v),
  ariaLabel,
  className,
}: {
  used: number;
  limit: number;
  size?: "sm" | "md";
  showLabel?: boolean;
  format?: (v: number) => string;
  ariaLabel: string;
  className?: string;
}) {
  const over = used > limit;
  const pct = limit > 0 ? (used / limit) * 100 : 0;
  const text = over ? `Over limit by ${format(used - limit)}` : `${format(used)} of ${format(limit)} · ${Math.round(pct)}%`;
  return (
    <span className={cn("block w-full", className)}>
      <span
        role="meter"
        aria-valuemin={0}
        aria-valuemax={limit}
        aria-valuenow={used}
        aria-valuetext={text}
        aria-label={`${ariaLabel}: ${format(used)} of ${format(limit)} used`}
        className={cn("block w-full overflow-hidden rounded-full bg-surface-2", size === "sm" ? "h-1" : "h-1.5")}
      >
        <span data-testid="usage-fill" className={cn("block h-full rounded-full", over && "bg-negative")} style={usageFillStyle(used, limit)} />
      </span>
      {showLabel && (
        <span className="mt-1 block text-[12px] tabular-nums">
          {over ? (
            <span className="text-negative">{text}</span>
          ) : (
            <>
              <span className="text-text-primary">
                {format(used)} of {format(limit)}
              </span>{" "}
              · <span data-testid="usage-percent" className={TONE_CLASS[usageTone(pct)]}>{Math.round(pct)}%</span>
            </>
          )}
        </span>
      )}
    </span>
  );
}

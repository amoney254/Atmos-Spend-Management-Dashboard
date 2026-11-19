import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";
import { formatCurrency } from "@/lib/format";

/** Above this share of the limit the fill turns orange (near a limit). */
export const NEAR_LIMIT = 0.8;

export type UsageTone = "secondary" | "warning" | "negative";

/** Percent label color: secondary below 70%, warning 70–90%, negative above 90%. */
export function usageTone(pct: number): UsageTone {
  if (pct > 90) return "negative";
  if (pct >= 70) return "warning";
  return "secondary";
}

/**
 * Fill style for a bar: a solid fill (no gradients in charts). Ink up to 80% of
 * the limit, orange above it; over the limit the bar is full and red (the class
 * is set by the caller).
 */
export function usageFillStyle(used: number, limit: number): CSSProperties {
  const ratio = limit > 0 ? Math.max(0, used) / limit : used > 0 ? Infinity : 0;
  if (ratio > 1) return { width: "100%" };
  return {
    width: `${ratio * 100}%`,
    backgroundColor: ratio > NEAR_LIMIT ? "var(--color-accent)" : "var(--color-text-primary)",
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
        className={cn("block w-full overflow-hidden rounded-full bg-track", size === "sm" ? "h-1" : "h-1.5")}
      >
        <span data-testid="usage-fill" className={cn("block h-full rounded-full transition-[width] duration-500 ease-[var(--ease-out)]", over && "bg-negative")} style={usageFillStyle(used, limit)} />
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

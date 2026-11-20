"use client";

import { useRef, type CSSProperties } from "react";
import { cn } from "@/lib/utils";
import { gradientAt } from "@/lib/chart-colors";
import { formatCurrency } from "@/lib/format";
import { useFirstView } from "@/hooks/use-first-view";

// Use of a limit: green at 0% of the limit, amber at 50%, red at 100%, the
// same scale the trend sparklines use (lib/chart-colors.ts gradientAt).
const GRADIENT = `linear-gradient(to right, ${gradientAt(1, "worse-to-better")} 0%, ${gradientAt(0.5, "worse-to-better")} 50%, ${gradientAt(0, "worse-to-better")} 100%)`;
// Completion: the same gradient reversed. Red/amber when little is done, green when complete.
const COMPLETION_GRADIENT = `linear-gradient(to right, ${gradientAt(0, "worse-to-better")} 0%, ${gradientAt(0.5, "worse-to-better")} 50%, ${gradientAt(1, "worse-to-better")} 100%)`;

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
export function usageFillStyle(used: number, limit: number, gradient: string = GRADIENT): CSSProperties {
  const ratio = limit > 0 ? Math.max(0, used) / limit : used > 0 ? Infinity : 0;
  if (ratio > 1) return { width: "100%" };
  const fill = ratio * 100;
  return {
    width: `${fill}%`,
    backgroundImage: gradient,
    backgroundSize: fill > 0 ? `${(100 / fill) * 100}% 100%` : "100% 100%",
    backgroundPosition: "left",
    backgroundRepeat: "no-repeat",
  };
}

const TONE_CLASS: Record<UsageTone, string> = { secondary: "text-text-secondary", warning: "text-warning", negative: "text-negative" };

function Track({ size, onPhoto, children, ...aria }: { size: "sm" | "md"; onPhoto?: boolean; children: React.ReactNode } & React.AriaAttributes & { role?: string }) {
  return (
    <span {...aria} className={cn("block w-full overflow-hidden rounded-full", onPhoto ? "bg-white/25" : "bg-track", size === "sm" ? "h-1" : "h-1.5")}>
      {children}
    </span>
  );
}

/** Use of a limit, filled with the Atmos gradient. Grows from 0 on first view. */
export function UsageBar({
  used,
  limit,
  size = "md",
  showLabel = false,
  format = (v) => formatCurrency(v),
  ariaLabel,
  className,
  onPhoto = false,
}: {
  used: number;
  limit: number;
  size?: "sm" | "md";
  showLabel?: boolean;
  format?: (v: number) => string;
  ariaLabel: string;
  className?: string;
  /** On a photo tile: the track is white at 25%. */
  onPhoto?: boolean;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const phase = useFirstView(ref);
  const over = used > limit;
  const pct = limit > 0 ? (used / limit) * 100 : 0;
  const text = over ? `Over limit by ${format(used - limit)}` : `${format(used)} of ${format(limit)} · ${Math.round(pct)}%`;
  return (
    <span ref={ref} className={cn("block w-full", className)}>
      <Track
        size={size}
        onPhoto={onPhoto}
        role="meter"
        aria-valuemin={0}
        aria-valuemax={limit}
        aria-valuenow={used}
        aria-valuetext={text}
        aria-label={`${ariaLabel}: ${format(used)} of ${format(limit)} used`}
      >
        <span data-testid="usage-fill" data-grow={phase} className={cn("bar-fill block h-full rounded-full", over && "bg-negative")} style={usageFillStyle(used, limit)} />
      </Track>
      {showLabel && (
        <span className="mt-1.5 block text-[max(11px,0.75rem)] tabular-nums">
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

/** Completion (receipts collected, sync progress, statement paid): the reversed gradient, green when complete. */
export function CompletionBar({ done, total, size = "md", ariaLabel, className }: { done: number; total: number; size?: "sm" | "md"; ariaLabel: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const phase = useFirstView(ref);
  const share = total > 0 ? Math.min(1, Math.max(0, done / total)) : 0;
  return (
    <span ref={ref} className={cn("block w-full", className)}>
      <Track size={size} role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-label={`${ariaLabel}: ${done} of ${total}`}>
        <span data-testid="completion-fill" data-grow={phase} className="bar-fill block h-full rounded-full" style={usageFillStyle(share, 1, COMPLETION_GRADIENT)} />
      </Track>
    </span>
  );
}

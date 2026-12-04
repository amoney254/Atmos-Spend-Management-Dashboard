import { cn } from "@/lib/utils";
import type { HTMLAttributes } from "react";

export type PillTone = "neutral" | "positive" | "negative" | "warning" | "scheduled";

// Only action states get color. Warning (needs attention) and negative
// (failed, declined) keep a soft tint; done, scheduled and neutral states are
// quiet grey text with a small dot, so a column of "Active" or "Scheduled"
// reads as background and the rows that need someone stand out.
const TONE_CLASSES: Record<PillTone, string> = {
  neutral: "px-0 text-text-secondary",
  positive: "px-0 text-text-secondary",
  negative: "bg-negative-tint px-2 text-negative",
  warning: "bg-accent-tint px-2 text-accent-ink",
  scheduled: "px-0 text-text-secondary",
};

const QUIET: Record<PillTone, boolean> = { neutral: false, positive: true, scheduled: true, negative: false, warning: false };

export function Pill({
  tone = "neutral",
  className,
  children,
  check,
  ...props
}: HTMLAttributes<HTMLSpanElement> & { tone?: PillTone; /** Legacy: positive pills used to show "✓". Ignored. */ check?: boolean }) {
  void check; // kept for callers; quiet pills no longer draw a check mark
  return (
    <span className={cn("inline-flex h-[1.375rem] items-center gap-1.5 whitespace-nowrap rounded-md text-[max(11px,0.75rem)] font-medium", TONE_CLASSES[tone], className)} {...props}>
      {QUIET[tone] && <StatusDot tone={tone} />}
      {children}
    </span>
  );
}

const DOT: Record<PillTone, string> = {
  positive: "bg-positive",
  negative: "bg-negative",
  warning: "bg-accent",
  scheduled: "bg-lavender",
  neutral: "bg-text-tertiary",
};

export function StatusDot({ tone = "positive", className }: { tone?: PillTone; className?: string }) {
  return <span className={cn("inline-block h-1.5 w-1.5 shrink-0 rounded-full", DOT[tone], className)} />;
}

/** Row status: a colored dot and plain text. */
export function StatusText({ tone = "neutral", children, className }: { tone?: PillTone; children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 whitespace-nowrap text-[0.8125rem] text-text-secondary", className)}>
      <StatusDot tone={tone} />
      {children}
    </span>
  );
}

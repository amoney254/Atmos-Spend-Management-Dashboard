import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import type { HTMLAttributes } from "react";

export type PillTone = "neutral" | "positive" | "negative" | "warning" | "scheduled";

// Soft tints. Green = matched or done, orange = needs attention, lavender =
// scheduled, red = failed or declined only, grey outline = neutral.
const TONE_CLASSES: Record<PillTone, string> = {
  neutral: "text-text-secondary shadow-[inset_0_0_0_1px_var(--color-border-strong)]",
  positive: "bg-positive-tint text-positive",
  negative: "bg-negative-tint text-negative",
  warning: "bg-accent-tint text-accent-ink",
  scheduled: "bg-lavender-tint text-lavender-ink",
};

export function Pill({
  tone = "neutral",
  className,
  children,
  check,
  ...props
}: HTMLAttributes<HTMLSpanElement> & { tone?: PillTone; /** Show "✓" on positive pills (default true). */ check?: boolean }) {
  const showCheck = tone === "positive" && check !== false;
  return (
    <span className={cn("inline-flex h-[1.375rem] items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-[max(11px,0.75rem)] font-medium", TONE_CLASSES[tone], className)} {...props}>
      {showCheck && <Check size="0.6875rem" strokeWidth={2.5} className="-ml-0.5 shrink-0" aria-hidden />}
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

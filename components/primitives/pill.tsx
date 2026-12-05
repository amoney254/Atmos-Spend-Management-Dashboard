import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import type { HTMLAttributes } from "react";

export type PillTone = "neutral" | "positive" | "negative" | "warning" | "scheduled";

// Only things that need attention get a tinted badge: orange = needs
// attention, red = failed or declined. Everything else (done, neutral,
// scheduled) is plain text, so badges stand out when they matter.
const TONE_CLASSES: Record<PillTone, string> = {
  neutral: "!h-auto !px-0 text-text-secondary",
  positive: "!h-auto !px-0 text-positive",
  negative: "bg-negative-tint text-negative",
  warning: "bg-accent-tint text-accent-ink",
  scheduled: "!h-auto !px-0 text-text-secondary",
};

export function Pill({
  tone = "neutral",
  className,
  children,
  check,
  ...props
}: HTMLAttributes<HTMLSpanElement> & { tone?: PillTone; /** Show "✓" on positive pills (default true). */ check?: boolean }) {
  void check; // Kept for callers; plain-text badges carry no tick.
  const showCheck = false;
  return (
    <span className={cn("inline-flex h-[1.375rem] items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-[max(11px,0.75rem)] font-normal", TONE_CLASSES[tone], className)} {...props}>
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

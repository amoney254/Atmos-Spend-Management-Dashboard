import { cn } from "@/lib/utils";
import type { HTMLAttributes } from "react";

export type PillTone = "neutral" | "positive" | "negative" | "warning";

const TONE_CLASSES: Record<PillTone, string> = {
  neutral: "border-border-strong text-text-secondary",
  positive: "border-positive/30 text-positive",
  negative: "border-negative/30 text-negative",
  warning: "border-warning/30 text-warning",
};

export function Pill({
  tone = "neutral",
  className,
  ...props
}: HTMLAttributes<HTMLSpanElement> & { tone?: PillTone }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
        TONE_CLASSES[tone],
        className
      )}
      {...props}
    />
  );
}

export function StatusDot({ tone = "positive" }: { tone?: PillTone }) {
  const dotColor =
    tone === "positive" ? "bg-positive" : tone === "negative" ? "bg-negative" : tone === "warning" ? "bg-warning" : "bg-text-tertiary";
  return <span className={cn("inline-block h-1.5 w-1.5 rounded-full", dotColor)} />;
}

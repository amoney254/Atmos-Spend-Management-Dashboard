import { ArrowDown, ArrowUp, Minus } from "lucide-react";
import { cn } from "@/lib/utils";

export type DeltaTone = "positive" | "negative" | "warning" | "neutral";

// Deltas state facts, not verdicts: a move in the better direction is drawn
// in neutral grey and one in the worse direction in orange (needs attention).
// Green is kept for matched/synced and red for failures and negative values.
const TONE_CLASS: Record<DeltaTone, string> = {
  positive: "text-text-secondary",
  negative: "text-accent-ink",
  warning: "text-accent-ink",
  neutral: "text-text-tertiary",
};

/**
 * Sign-based sentiment: for most metrics a positive delta is good, but for
 * "negative is good" metrics (attrition, delinquency, cost) the sign flips.
 */
export function deltaToneForSign(delta: number, negativeIsGood = false): DeltaTone {
  if (delta === 0) return "neutral";
  const isGood = negativeIsGood ? delta < 0 : delta > 0;
  return isGood ? "positive" : "negative";
}

/**
 * Band-based sentiment for metrics like utilisation, where neither "up" nor
 * "down" is inherently good — only distance from a healthy band matters.
 * Moving into/toward the band is good, moving away is a caution, and moving
 * far outside it is a problem.
 */
export function deltaToneForBand(previousValue: number, currentValue: number, bandMin: number, bandMax: number): DeltaTone {
  const distance = (v: number) => (v < bandMin ? bandMin - v : v > bandMax ? v - bandMax : 0);
  const prevDistance = distance(previousValue);
  const currDistance = distance(currentValue);
  if (currDistance === 0) return "positive";
  if (currDistance < prevDistance) return "positive";
  if (currDistance > prevDistance * 1.5 || currDistance > (bandMax - bandMin)) return "negative";
  return "warning";
}

/** Directional arrow + semantically-colored delta, with a tooltip explaining the sentiment rule. */
export function DeltaLine({
  value,
  tone,
  title,
  className,
  children,
}: {
  value: number;
  tone: DeltaTone;
  title?: string;
  className?: string;
  children: React.ReactNode;
}) {
  const Arrow = value > 0 ? ArrowUp : value < 0 ? ArrowDown : Minus;
  return (
    <span className={cn("inline-flex items-center gap-1 text-[max(11px,0.75rem)] tabular-nums", TONE_CLASS[tone], className)} title={title}>
      <Arrow size="0.75rem" strokeWidth={2.5} className="shrink-0" />
      {children}
    </span>
  );
}

/** Neutral delta pill ("↑ 4.2% vs same days last month"): a grey capsule, no judgement. */
export function DeltaPill({ value, children, className }: { value: number; children: React.ReactNode; className?: string }) {
  const Arrow = value > 0 ? ArrowUp : value < 0 ? ArrowDown : Minus;
  return (
    <span className={cn("inline-flex h-[1.375rem] items-center gap-1 whitespace-nowrap rounded-full bg-surface-2 px-2.5 text-[max(11px,0.75rem)] tabular-nums text-text-secondary", className)}>
      <Arrow size="0.6875rem" strokeWidth={2.25} className="shrink-0" aria-hidden />
      {children}
    </span>
  );
}

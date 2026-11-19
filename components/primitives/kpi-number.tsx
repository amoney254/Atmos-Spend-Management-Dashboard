import { cn } from "@/lib/utils";

const LONG_VALUE_THRESHOLD = 9;

export function KpiNumber({ children, className }: { children: string; className?: string }) {
  const isLong = children.length >= LONG_VALUE_THRESHOLD;

  return (
    <span
      className={cn(
        "block whitespace-nowrap font-medium tabular-nums leading-[1.1] text-text-primary",
        isLong ? "text-[clamp(20px,2vw,28px)]" : "text-[clamp(24px,2.4vw,36px)]",
        className
      )}
    >
      {children}
    </span>
  );
}

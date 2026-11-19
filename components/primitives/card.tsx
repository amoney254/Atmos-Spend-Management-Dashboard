import { cn } from "@/lib/utils";
import type { HTMLAttributes } from "react";

// clsx doesn't resolve conflicting Tailwind utilities, so the default
// padding only applies when the caller doesn't pass its own p-*.
const HAS_PADDING = /(^|\s)p-/;

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("rounded-xl border border-border bg-surface-1", !HAS_PADDING.test(className ?? "") && "p-6", className)} {...props} />;
}

export function CardHeader({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("mb-4 flex items-start justify-between gap-4", className)} {...props} />;
}

export function CardLabel({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p
      className={cn("text-[10px] font-medium uppercase tracking-[0.08em] leading-[1.3] text-text-tertiary", className)}
      {...props}
    />
  );
}

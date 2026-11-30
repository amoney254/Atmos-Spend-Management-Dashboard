import { cn } from "@/lib/utils";
import type { HTMLAttributes } from "react";

// clsx doesn't resolve conflicting Tailwind utilities, so the default
// padding only applies when the caller doesn't pass its own p-*.
const HAS_PADDING = /(^|\s)p-/;

/**
 * White card: radius 12, flat, a 1px hairline (no floating shadow), 24px padding.
 * Enters with the page's card stagger. `interactive` cards lift 2px on hover;
 * static cards never move.
 */
export function Card({ className, interactive = false, ...props }: HTMLAttributes<HTMLDivElement> & { interactive?: boolean }) {
  // The old 20px card padding becomes the new 24px.
  const cls = (className ?? "").replace(/(^|\s)p-5(?=\s|$)/, "$1p-6");
  return (
    <div
      data-card=""
      className={cn("info-surface rounded-[var(--radius-card)] bg-surface-1 shadow-card", !HAS_PADDING.test(cls) && "p-6", interactive && "card-lift cursor-pointer", cls)}
      {...props}
    />
  );
}

export function CardHeader({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("mb-5 flex items-start justify-between gap-4", className)} {...props} />;
}

/** Card title: 17px / 600 / -0.01em. */
export function CardTitle({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
  return <h2 className={cn("text-[1.0625rem] font-semibold leading-snug tracking-[-0.01em] text-text-primary", className)} {...props} />;
}

/** Small grey label above a figure, sentence case. */
export function CardLabel({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn("text-[0.8125rem] leading-[1.3] text-text-secondary", className)} {...props} />;
}

/** Inner tile on a card: radius 8, warm canvas fill. */
export function InnerTile({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("rounded-[var(--radius-tile)] bg-surface-2 p-4", className)} {...props} />;
}

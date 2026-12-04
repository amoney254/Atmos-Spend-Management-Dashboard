"use client";

import { useRef } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { useSlidingIndicator } from "@/hooks/use-sliding-indicator";

export type Segment = {
  key: string;
  label: React.ReactNode;
  /** Grey numerals, or an orange-tint pill when the count needs action. */
  count?: number;
  countTone?: "neutral" | "alert";
  /** Renders as a link (level-2 sub-pages); otherwise a tab button. */
  href?: string;
  ariaLabel?: string;
};

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30";

export function SegmentCount({ count, tone = "neutral", active }: { count: number; tone?: "neutral" | "alert"; active?: boolean }) {
  if (tone === "alert") {
    if (count <= 0) return null;
    return (
      <span className="inline-flex h-[1.125rem] min-w-[1.125rem] items-center justify-center rounded-[0.25rem] bg-accent-tint px-1 text-[max(11px,0.6875rem)] font-medium tabular-nums text-accent-ink" aria-label={`${count} need action`}>
        {count}
      </span>
    );
  }
  return <span className={cn("text-[max(11px,0.75rem)] tabular-nums", active ? "text-text-secondary" : "text-text-tertiary")}>{count}</span>;
}

/**
 * Flat tab row: no track; the active item gets a white 6px-radius tile with a
 * hairline that slides between items. Used for in-page views and filters.
 */
export function SegmentedControl({
  segments,
  active,
  onChange,
  ariaLabel,
  size = "md",
  trailing,
  className,
  role,
}: {
  segments: Segment[];
  active: string | null;
  onChange?: (key: string) => void;
  ariaLabel: string;
  size?: "sm" | "md";
  /** Extra control inside the track after the segments (e.g. a "More" menu). Give it data-indicator-key to let the thumb land on it. */
  trailing?: React.ReactNode;
  className?: string;
  /** "tablist" for in-page tabs; navigation lists omit it. */
  role?: "tablist";
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { rect, animate } = useSlidingIndicator(ref, active);
  const height = size === "sm" ? "h-7 px-2.5 text-[0.8125rem]" : "h-8 px-3 text-[0.8125rem]";

  return (
    <div
      ref={ref}
      role={role}
      aria-label={ariaLabel}
      className={cn("relative inline-flex max-w-full items-center gap-0.5 overflow-x-auto p-px [scrollbar-width:none]", className)}
    >
      {rect && (
        <span
          aria-hidden
          className={cn("pointer-events-none absolute bottom-px left-0 top-px rounded-[var(--radius-control)] bg-surface-1 shadow-[0_0_0_1px_var(--color-border-strong)]", animate && "slide-indicator")}
          style={{ width: rect.width, transform: `translateX(${rect.x}px)` }}
        />
      )}
      {segments.map((s) => {
        const isActive = s.key === active;
        const cls = cn(
          "relative flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[var(--radius-control)] transition-colors duration-[140ms]",
          height,
          FOCUS,
          isActive ? "font-medium text-text-primary" : "text-text-secondary hover:text-text-primary",
          isActive && !rect && "bg-surface-1 shadow-[0_0_0_1px_var(--color-border-strong)]"
        );
        const inner = (
          <>
            {s.label}
            {s.count !== undefined && <SegmentCount count={s.count} tone={s.countTone} active={isActive} />}
          </>
        );
        return s.href ? (
          <Link key={s.key} href={s.href} data-indicator-key={s.key} aria-current={isActive ? "page" : undefined} aria-label={s.ariaLabel} className={cls}>
            {inner}
          </Link>
        ) : (
          <button
            key={s.key}
            type="button"
            role={role === "tablist" ? "tab" : undefined}
            aria-selected={role === "tablist" ? isActive : undefined}
            aria-pressed={role === "tablist" ? undefined : isActive}
            aria-label={s.ariaLabel}
            data-indicator-key={s.key}
            onClick={() => onChange?.(s.key)}
            className={cls}
          >
            {inner}
          </button>
        );
      })}
      {trailing}
    </div>
  );
}

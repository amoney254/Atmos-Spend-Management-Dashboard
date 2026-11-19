"use client";

import { SegmentedControl } from "@/components/primitives/segmented";
import { cn } from "@/lib/utils";

export type PageTab<T extends string> = { id: T; label: string; count?: number; countTone?: "neutral" | "negative" };

/** Level 3: in-page tabs as a compact segmented control, with an optional control on the right. */
export function PageTabs<T extends string>({
  tabs,
  active,
  onChange,
  right,
  ariaLabel = "Views",
  className,
}: {
  tabs: PageTab<T>[];
  active: T;
  onChange: (id: T) => void;
  right?: React.ReactNode;
  ariaLabel?: string;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-center justify-between gap-3", className)}>
      <SegmentedControl
        role="tablist"
        size="sm"
        ariaLabel={ariaLabel}
        active={active}
        onChange={(k) => onChange(k as T)}
        segments={tabs.map((t) => ({ key: t.id, label: t.label, count: t.count, countTone: t.countTone === "negative" ? "alert" : "neutral" }))}
      />
      {right && <div>{right}</div>}
    </div>
  );
}

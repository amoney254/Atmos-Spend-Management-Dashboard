"use client";

import { cn } from "@/lib/utils";

export type PageTab<T extends string> = { id: T; label: string; count?: number; countTone?: "neutral" | "negative" };

export function PageTabs<T extends string>({
  tabs,
  active,
  onChange,
  right,
  ariaLabel = "Views",
}: {
  tabs: PageTab<T>[];
  active: T;
  onChange: (id: T) => void;
  right?: React.ReactNode;
  ariaLabel?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-border">
      <div className="-mb-px flex items-center gap-1 overflow-x-auto" role="tablist" aria-label={ariaLabel}>
        {tabs.map((t) => {
          const isActive = active === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onChange(t.id)}
              className={cn(
                "relative flex shrink-0 items-center gap-1.5 whitespace-nowrap px-4 py-3 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30",
                isActive ? "text-text-primary" : "text-text-tertiary hover:text-text-secondary"
              )}
            >
              {t.label}
              {t.count !== undefined &&
                (t.countTone === "negative" && t.count > 0 ? (
                  <span className="flex h-[16px] min-w-[16px] items-center justify-center rounded-full bg-negative px-1 text-[10px] font-medium tabular-nums text-white">{t.count}</span>
                ) : (
                  <span className={cn("rounded-full bg-surface-2 px-1.5 text-[11px] tabular-nums", isActive ? "text-text-secondary" : "text-text-tertiary")}>{t.count}</span>
                ))}
              {isActive && <span className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-text-primary" />}
            </button>
          );
        })}
      </div>
      {right && <div className="pb-2">{right}</div>}
    </div>
  );
}

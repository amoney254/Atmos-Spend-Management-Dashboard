"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { DATE_RANGE_KEYS, dateRangeFor, dateRangeOptionLabel, type DateRangeKey } from "@/lib/date-range";
import { TODAY } from "@/lib/seed/now";

export type { DateRangeKey };

export function DateRangePill({ value, onChange }: { value: DateRangeKey; onChange: (v: DateRangeKey) => void }) {
  const [open, setOpen] = useState(false);
  const options = DATE_RANGE_KEYS.map((k) => dateRangeFor(k, TODAY));
  const current = options.find((o) => o.key === value) ?? options[0];

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Date range: ${current.label}`}
        onClick={() => setOpen((o) => !o)}
        className="flex h-8 items-center gap-2 rounded-full border border-border-strong bg-surface-1 px-3 text-[12px] text-text-secondary transition-colors hover:border-text-tertiary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30"
      >
        {current.label}
        <ChevronDown size={12} className={cn("text-text-tertiary transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div role="listbox" className="absolute right-0 top-[calc(100%+6px)] z-40 w-64 overflow-hidden rounded-lg border border-border-strong bg-surface-elevated py-1 shadow-xl">
            {options.map((opt) => (
              <button
                key={opt.key}
                type="button"
                role="option"
                aria-selected={opt.key === value}
                onClick={() => {
                  onChange(opt.key);
                  setOpen(false);
                }}
                className={cn(
                  "block w-full px-3 py-2 text-left text-[13px] leading-snug transition-colors hover:bg-surface-2",
                  opt.key === value ? "text-text-primary" : "text-text-secondary hover:text-text-primary"
                )}
              >
                {dateRangeOptionLabel(opt)}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

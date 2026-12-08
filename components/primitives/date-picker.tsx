"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { addDays, addMonths, endOfMonth, parseISODate, startOfMonth, weekday, type ISODate } from "@/lib/dates";
import { formatDateLong, formatMonth } from "@/lib/format";
import { isBankHoliday, isBusinessDay } from "@/lib/logic/business-days";

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

/** Text-style input that opens a month grid. With businessDaysOnly, weekends and US bank holidays are disabled. */
export function DatePicker({
  value,
  onChange,
  label,
  min,
  max,
  businessDaysOnly = false,
  className,
}: {
  value: ISODate;
  onChange: (value: ISODate) => void;
  label: string;
  min?: ISODate;
  max?: ISODate;
  businessDaysOnly?: boolean;
  className?: string;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(startOfMonth(value));
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function isDisabled(d: ISODate): boolean {
    if (min && d < min) return true;
    if (max && d > max) return true;
    if (businessDaysOnly && !isBusinessDay(d)) return true;
    return false;
  }

  const first = startOfMonth(month);
  const lead = weekday(first);
  const last = Number(endOfMonth(month).slice(8, 10));
  const cells: (ISODate | null)[] = [...Array.from({ length: lead }, () => null), ...Array.from({ length: last }, (_, i) => addDays(first, i))];

  return (
    <div ref={wrapRef} className={cn("relative", className)}>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <button
        id={id}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setMonth(startOfMonth(value));
          setOpen((o) => !o);
        }}
        className="flex h-9 w-full items-center gap-2 rounded-[0.75rem] border border-border-strong bg-surface-elevated px-3 text-left text-[0.875rem] tabular-nums text-text-primary transition-colors hover:border-[#d2cec8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30"
      >
        <Calendar size="0.8125rem" className="text-text-tertiary" />
        <span className="flex-1">{formatDateLong(value)}</span>
      </button>
      {open && (
        <div role="dialog" aria-label={`${label} calendar`} className="absolute left-0 top-[calc(100%+0.375rem)] z-40 w-[17.5rem] animate-drop-in rounded-[1.125rem] bg-surface-elevated p-3 shadow-pop">
          <div className="mb-2 flex items-center justify-between">
            <button type="button" aria-label="Previous month" onClick={() => setMonth(addMonths(month, -1))} className="press flex h-7 w-7 items-center justify-center rounded-full text-text-secondary hover:bg-surface-2">
              <ChevronLeft size="0.875rem" />
            </button>
            <span className="text-[0.8125rem] font-medium text-text-primary">{formatMonth(month)}</span>
            <button type="button" aria-label="Next month" onClick={() => setMonth(addMonths(month, 1))} className="press flex h-7 w-7 items-center justify-center rounded-full text-text-secondary hover:bg-surface-2">
              <ChevronRight size="0.875rem" />
            </button>
          </div>
          <div className="grid grid-cols-7 gap-0.5 text-center">
            {WEEKDAYS.map((w) => (
              <span key={w} className="py-1 text-[max(11px,0.6875rem)] text-text-tertiary">
                {w}
              </span>
            ))}
            {cells.map((d, i) =>
              d === null ? (
                <span key={`blank-${i}`} />
              ) : (
                <button
                  key={d}
                  type="button"
                  disabled={isDisabled(d)}
                  onClick={() => {
                    onChange(d);
                    setOpen(false);
                  }}
                  aria-label={`${formatDateLong(d)}${isBankHoliday(d) ? ", bank holiday" : ""}`}
                  aria-pressed={d === value}
                  className={cn(
                    "h-8 rounded-md text-[max(11px,0.75rem)] tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30",
                    d === value ? "bg-text-primary text-white" : "text-text-primary hover:bg-surface-2",
                    "disabled:cursor-not-allowed disabled:bg-transparent disabled:text-text-tertiary/50 disabled:line-through"
                  )}
                >
                  {parseISODate(d).getUTCDate()}
                </button>
              )
            )}
          </div>
          {businessDaysOnly && <p className="mt-2 text-[max(11px,0.6875rem)] text-text-tertiary">Weekends and bank holidays are unavailable.</p>}
        </div>
      )}
    </div>
  );
}

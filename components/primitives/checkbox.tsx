"use client";

import { useEffect, useId, useRef } from "react";
import { Check, Minus } from "lucide-react";
import { cn } from "@/lib/utils";

/** 16px checkbox over a real (visually hidden) <input type="checkbox">. */
export function Checkbox({
  checked,
  onChange,
  label,
  hideLabel = false,
  indeterminate = false,
  disabled,
  className,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  hideLabel?: boolean;
  indeterminate?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  const id = useId();
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate;
  }, [indeterminate]);
  const on = checked || indeterminate;

  return (
    <label
      htmlFor={id}
      onClick={(e) => e.stopPropagation()}
      className={cn("inline-flex cursor-pointer items-center gap-2 text-[0.8125rem] text-text-primary", disabled && "cursor-not-allowed opacity-50", className)}
    >
      <span className="relative inline-flex h-4 w-4 shrink-0">
        <input
          ref={ref}
          id={id}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
          className="peer absolute inset-0 h-4 w-4 cursor-pointer opacity-0"
        />
        <span
          aria-hidden
          className={cn(
            "pointer-events-none flex h-4 w-4 items-center justify-center rounded-[0.25rem] border transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-text-primary/30",
            on ? "border-text-primary bg-text-primary text-white" : "border-border-strong bg-surface-elevated"
          )}
        >
          {indeterminate ? <Minus size="0.6875rem" strokeWidth={3} /> : checked ? <Check size="0.6875rem" strokeWidth={3} /> : null}
        </span>
      </span>
      <span className={cn(hideLabel && "sr-only")}>{label}</span>
    </label>
  );
}

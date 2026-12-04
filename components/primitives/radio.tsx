"use client";

import { useId } from "react";
import { cn } from "@/lib/utils";

/** 16px radio over a real (visually hidden) <input type="radio">. */
export function Radio({
  name,
  value,
  checked,
  onChange,
  label,
  disabled,
  className,
}: {
  name: string;
  value: string;
  checked: boolean;
  onChange: (value: string) => void;
  label: React.ReactNode;
  disabled?: boolean;
  className?: string;
}) {
  const id = useId();
  return (
    <label htmlFor={id} className={cn("inline-flex cursor-pointer items-center gap-2 text-[0.8125rem] text-text-primary", disabled && "cursor-not-allowed opacity-50", className)}>
      <RadioDot id={id} name={name} value={value} checked={checked} disabled={disabled} onChange={onChange} />
      <span>{label}</span>
    </label>
  );
}

function RadioDot({
  id,
  name,
  value,
  checked,
  disabled,
  onChange,
  ariaLabel,
}: {
  id: string;
  name: string;
  value: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (value: string) => void;
  ariaLabel?: string;
}) {
  return (
    <span className="relative inline-flex h-4 w-4 shrink-0">
      <input
        id={id}
        type="radio"
        name={name}
        value={value}
        checked={checked}
        disabled={disabled}
        onChange={() => onChange(value)}
        aria-label={ariaLabel}
        className="peer absolute inset-0 h-4 w-4 cursor-pointer opacity-0 disabled:cursor-not-allowed"
      />
      <span
        aria-hidden
        className={cn(
          "pointer-events-none flex h-4 w-4 items-center justify-center rounded-full border transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-text-primary/30",
          checked ? "border-text-primary bg-text-primary" : "border-border-strong bg-surface-elevated"
        )}
      >
        {checked && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
      </span>
    </span>
  );
}

/** Selectable card with a radio inside — used for the Pay with choice. */
export function RadioCard({
  name,
  value,
  checked,
  onChange,
  title,
  description,
  right,
  disabled,
  disabledReason,
  ariaLabel,
  compact = false,
}: {
  name: string;
  value: string;
  checked: boolean;
  onChange: (value: string) => void;
  title: string;
  description: React.ReactNode;
  right?: React.ReactNode;
  disabled?: boolean;
  disabledReason?: string;
  /** The radio's accessible name, when the title alone should name it. */
  ariaLabel?: string;
  compact?: boolean;
}) {
  const id = useId();
  return (
    <label
      htmlFor={id}
      className={cn(
        "flex cursor-pointer items-start gap-3 rounded-[var(--radius-tile)] border transition-colors duration-[140ms]",
        compact ? "p-3" : "p-4",
        checked ? "border-text-primary bg-surface-elevated" : "border-border bg-surface-1 hover:border-border-strong",
        disabled && "cursor-not-allowed"
      )}
    >
      <span className="pt-0.5">
        <RadioDot id={id} name={name} value={value} checked={checked} disabled={disabled} onChange={onChange} ariaLabel={ariaLabel} />
      </span>
      <span className={cn("min-w-0 flex-1", disabled && "opacity-60")}>
        <span className="block text-[0.875rem] font-medium text-text-primary">{title}</span>
        <span className="mt-0.5 block text-[max(11px,0.75rem)] text-text-secondary">{description}</span>
        {disabled && disabledReason && <span className="mt-1 block text-[max(11px,0.75rem)] text-negative">{disabledReason}</span>}
      </span>
      {right && <span className={cn("shrink-0 text-[0.8125rem] font-medium tabular-nums text-text-primary", disabled && "opacity-60")}>{right}</span>}
    </label>
  );
}

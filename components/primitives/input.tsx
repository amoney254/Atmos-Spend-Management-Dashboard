import { Search } from "lucide-react";
import { cn } from "@/lib/utils";
import type { InputHTMLAttributes, TextareaHTMLAttributes } from "react";

const FIELD =
  "max-w-full rounded-[var(--radius-input)] border border-border-strong bg-surface-elevated px-3 text-[0.875rem] text-text-primary transition-[border-color,box-shadow] duration-[140ms] placeholder:text-text-tertiary hover:border-[#d2cec8] focus:border-text-tertiary focus:outline-none focus:ring-2 focus:ring-text-primary/10 disabled:cursor-not-allowed disabled:opacity-50";

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn("h-9", FIELD, className)} {...props} />;
}

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn("min-h-[6rem] py-2", FIELD, className)} {...props} />;
}

/** Select with the field styling and a drawn chevron (no native arrow), so filter rows read as one toolbar. */
export function Select({
  className,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cn("select-field h-9 cursor-pointer", FIELD, "pr-8", className)} {...props}>
      {children}
    </select>
  );
}

/**
 * Search field with a leading icon. It is at least as wide as its placeholder,
 * so the hint never gets cut off ("Search vendor, invoice, PO or amount").
 */
export function SearchInput({ className, placeholder, style, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  const width = placeholder ? `calc(${(placeholder.length * 0.6).toFixed(2)}em + 3rem)` : undefined;
  return (
    <span className={cn("relative inline-flex max-w-full text-[0.8125rem]", className)} style={{ width, ...style }}>
      <Search size="0.875rem" aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-text-tertiary" />
      <input placeholder={placeholder} className={cn("h-8 min-w-0 flex-1 pl-8", FIELD, "text-[0.8125rem]")} {...props} />
    </span>
  );
}

/** Label + control stack used by every form in Drawers and settings cards. */
export function Field({ label, htmlFor, hint, children, className }: { label: string; htmlFor?: string; hint?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={htmlFor} className="text-[0.8125rem] text-text-secondary">
        {label}
      </label>
      {children}
      {hint && <p className="text-[max(11px,0.75rem)] text-text-tertiary">{hint}</p>}
    </div>
  );
}

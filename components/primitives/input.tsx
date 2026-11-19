import { cn } from "@/lib/utils";
import type { InputHTMLAttributes, TextareaHTMLAttributes } from "react";

const FIELD =
  "max-w-full rounded-[12px] border border-border-strong bg-surface-elevated px-3 text-[14px] text-text-primary transition-[border-color,box-shadow] duration-[140ms] placeholder:text-text-tertiary hover:border-[#d2cec8] focus:border-text-tertiary focus:outline-none focus:ring-2 focus:ring-text-primary/10 disabled:cursor-not-allowed disabled:opacity-50";

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn("h-9", FIELD, className)} {...props} />;
}

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn("min-h-[96px] py-2", FIELD, className)} {...props} />;
}

export function Select({
  className,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cn("h-9", FIELD, className)} {...props}>
      {children}
    </select>
  );
}

/** Label + control stack used by every form in Drawers and settings cards. */
export function Field({ label, htmlFor, hint, children, className }: { label: string; htmlFor?: string; hint?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={htmlFor} className="text-[13px] text-text-secondary">
        {label}
      </label>
      {children}
      {hint && <p className="text-[12px] text-text-tertiary">{hint}</p>}
    </div>
  );
}

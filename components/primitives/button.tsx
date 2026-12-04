import { cn } from "@/lib/utils";
import type { ButtonHTMLAttributes } from "react";

type ButtonVariant = "primary" | "secondary" | "ghost";
type ButtonSize = "sm" | "md";

/** Buttons (6px radius): primary ink, secondary white with a hairline, ghost. 36px (sm 32px). Press scales to .97. */
export function buttonClass({ variant = "secondary", size = "md", className }: { variant?: ButtonVariant; size?: ButtonSize; className?: string } = {}) {
  return cn(
    "press inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[var(--radius-control)] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30 disabled:cursor-not-allowed disabled:opacity-40",
    size === "sm" ? "h-8 px-3 text-[0.8125rem]" : "h-9 px-3.5 text-[0.875rem]",
    variant === "primary" && "bg-text-primary text-white hover:bg-[#3a3a3c]",
    variant === "secondary" && "bg-surface-1 text-text-primary shadow-[0_0_0_1px_var(--color-border-strong)] hover:bg-surface-2",
    variant === "ghost" && "text-text-secondary hover:bg-surface-2 hover:text-text-primary",
    className
  );
}

export function Button({
  className,
  variant = "secondary",
  size = "md",
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: ButtonSize }) {
  return <button type={type} className={buttonClass({ variant, size, className })} {...props} />;
}

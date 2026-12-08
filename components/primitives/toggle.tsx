import { cn } from "@/lib/utils";

/** iOS-style switch: ink when on. */
export function Toggle({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!checked);
      }}
      className={cn(
        "relative inline-flex h-[1.625rem] w-[2.75rem] shrink-0 items-center rounded-full transition-colors duration-[220ms] ease-[var(--ease-out)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30 disabled:cursor-not-allowed disabled:opacity-40",
        checked ? "bg-text-primary" : "bg-[#e3e1dc]"
      )}
      aria-label={label}
    >
      <span
        className={cn(
          "inline-block h-[1.375rem] w-[1.375rem] rounded-full bg-white shadow-[0_1px_0.1875rem_rgba(0,0,0,0.15),0_1px_1px_rgba(0,0,0,0.06)] transition-transform duration-[220ms] ease-[var(--ease-out)]",
          checked ? "translate-x-[1.25rem]" : "translate-x-[0.125rem]"
        )}
      />
    </button>
  );
}

import { X } from "lucide-react";

export function FilterChip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <span className="inline-flex h-7 items-center gap-1.5 rounded-[var(--radius-control)] bg-surface-1 pl-3 pr-1 text-[max(11px,0.75rem)] font-medium text-text-primary shadow-[0_0_0_1px_var(--color-border-strong)]">
      {label}
      <button
        onClick={onRemove}
        className="press flex h-5 w-5 items-center justify-center rounded-[0.25rem] bg-surface-2 text-text-tertiary hover:text-text-primary"
        aria-label={`Remove filter ${label}`}
      >
        <X size="0.6875rem" />
      </button>
    </span>
  );
}

import { X } from "lucide-react";

export function FilterChip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-border-strong bg-surface-2 py-1 pl-3 pr-1.5 text-[12px] text-text-secondary">
      {label}
      <button
        onClick={onRemove}
        className="rounded-full p-0.5 text-text-tertiary hover:bg-surface-1 hover:text-text-primary"
        aria-label={`Remove filter ${label}`}
      >
        <X size={11} />
      </button>
    </span>
  );
}

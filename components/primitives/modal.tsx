"use client";

import { useRef } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useFocusTrap } from "@/hooks/use-focus-trap";

/** Centered dialog — shares the Drawer's overlay, Escape handling and focus trap. */
export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  className,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  useFocusTrap(panelRef, open, onClose);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
      <div className="absolute inset-0 animate-[fade-only_200ms_var(--ease-out)] bg-black/25" onClick={onClose} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={cn(
          "relative flex max-h-[85vh] w-full max-w-[32.5rem] animate-pop-in flex-col rounded-[var(--radius-card)] bg-surface-elevated shadow-pop outline-none",
          className
        )}
      >
        <div className="flex items-start justify-between gap-4 px-6 pb-2 pt-6">
          <h2 className="text-[1.0625rem] font-semibold tracking-[-0.01em] text-text-primary">{title}</h2>
          <button
            onClick={onClose}
            className="press flex h-8 w-8 items-center justify-center rounded-full bg-surface-2 text-text-secondary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30"
            aria-label="Close"
          >
            <X size="1rem" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-3 text-[0.875rem] text-text-secondary">{children}</div>
        {footer && <div className="flex justify-end gap-2 px-6 pb-6 pt-4">{footer}</div>}
      </div>
    </div>
  );
}

"use client";

import { useRef } from "react";
import { X } from "lucide-react";
import { cn, rem } from "@/lib/utils";
import { useFocusTrap } from "@/hooks/use-focus-trap";

export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  width = 480,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  width?: number;
}) {
  const panelRef = useRef<HTMLElement>(null);
  useFocusTrap(panelRef, open, onClose);

  return (
    <div
      className={cn(
        "fixed inset-0 z-50 isolate transition-opacity duration-[260ms] ease-[var(--ease-out)]",
        open ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
      )}
      aria-hidden={!open}
      inert={!open}
    >
      <div className="absolute inset-0 bg-black/20" onClick={onClose} />
      <aside
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={cn(
          "absolute bottom-2 right-2 top-2 flex max-w-[calc(100%-1rem)] flex-col overflow-hidden rounded-[1.5rem] bg-surface-elevated shadow-pop outline-none transition-transform duration-[260ms] ease-[var(--ease-out)]",
          open ? "translate-x-0" : "translate-x-[calc(100%+1rem)]"
        )}
        style={{ width: rem(width) }}
      >
        <div className="flex items-start justify-between gap-4 border-b border-border px-6 py-5">
          <div className="min-w-0">
            <h2 className="text-[1.0625rem] font-semibold tracking-[-0.01em] text-text-primary">{title}</h2>
            {subtitle && <p className="mt-1 text-[0.8125rem] text-text-secondary">{subtitle}</p>}
          </div>
          <button
            onClick={onClose}
            className="press flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-2 text-text-secondary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30"
            aria-label="Close"
          >
            <X size="1rem" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5">{open ? children : null}</div>
        {footer && open && <div className="flex justify-end gap-2 border-t border-border px-6 py-4">{footer}</div>}
      </aside>
    </div>
  );
}

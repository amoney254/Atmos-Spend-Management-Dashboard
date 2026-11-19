"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

export type ToastItem = { id: string; text: string };

function ToastRow({ text }: { text: string }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const raf = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div
      className={cn(
        "w-80 rounded-lg border border-border-strong bg-surface-elevated px-3.5 py-2.5 text-[12.5px] text-text-primary shadow-xl transition-all duration-300",
        shown ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0"
      )}
    >
      {text}
    </div>
  );
}

/** Fixed bottom-right toast stack. Fed by the global toast store (lib/stores/toast-store.ts). */
export function ToastStack({ toasts }: { toasts: ToastItem[] }) {
  return (
    <div className="pointer-events-none fixed bottom-5 right-5 z-[60] flex flex-col gap-2" role="status" aria-live="polite">
      {toasts.map((t) => (
        <ToastRow key={t.id} text={t.text} />
      ))}
    </div>
  );
}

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
        "max-w-[min(26.25rem,calc(100vw-2rem))] rounded-full bg-text-primary px-4 py-2.5 text-[0.8125rem] text-white shadow-pop transition-[transform,opacity] duration-[220ms] ease-[var(--ease-out)]",
        shown ? "translate-y-0 opacity-100" : "translate-y-3 opacity-0"
      )}
    >
      {text}
    </div>
  );
}

/** Fixed bottom-right toast stack. Fed by the global toast store (lib/stores/toast-store.ts). */
export function ToastStack({ toasts }: { toasts: ToastItem[] }) {
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-6 z-[60] flex flex-col items-center gap-2" role="status" aria-live="polite">
      {toasts.map((t) => (
        <ToastRow key={t.id} text={t.text} />
      ))}
    </div>
  );
}

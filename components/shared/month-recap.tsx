"use client";

import { useMemo } from "react";
import { cn } from "@/lib/utils";
import { buttonClass } from "@/components/primitives/button";
import { useAllSpend } from "@/components/overview/all-spend";
import { monthRecap } from "@/lib/insights/month-recap";
import { useBills } from "@/lib/stores/billpay-store";
import { useCardBalance } from "@/lib/stores/derived";
import { toast } from "@/lib/stores/toast-store";
import { TODAY } from "@/lib/seed/now";

/** A plain-English recap of the month so far, for the group or one property, ready to copy or email to owners. */
export function MonthRecapCard({ scope, className, limit }: { scope: string | null; className?: string; /** Show only the first few lines. */ limit?: number }) {
  const { all } = useAllSpend();
  const bills = useBills();
  const card = useCardBalance();
  const recap = useMemo(() => {
    const row = scope ? card.byProperty.find((p) => p.owner === scope) : null;
    const cardUse = scope ? (row ? { used: row.used, limit: row.limit } : null) : { used: card.balance, limit: card.limit };
    return monthRecap({ records: all, bills, scope, today: TODAY, cardUse });
  }, [all, bills, scope, card]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(recap.text);
      toast("Recap copied.");
    } catch {
      toast("Couldn't copy. Select the text and copy it instead.");
    }
  }

  const mailto = `mailto:?subject=${encodeURIComponent(recap.title)}&body=${encodeURIComponent(recap.text)}`;

  return (
    <section aria-label="Month recap" className={cn("info-surface rounded-[1.375rem] bg-surface-1 p-6 shadow-card", className)} data-card="">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[1.0625rem] font-semibold tracking-[-0.01em] text-text-primary">{recap.title.replace(/^.*?:\s*/, "").replace(/^./, (c) => c.toUpperCase())}</h2>
        <div className="flex gap-2">
          <button type="button" onClick={copy} className={buttonClass({ size: "sm" })}>
            Copy
          </button>
          <a href={mailto} className={buttonClass({ size: "sm" })}>
            Email to owners
          </a>
        </div>
      </div>
      {/* One point per line instead of paragraphs. */}
      <ul className="mt-3 flex max-w-[52rem] list-disc flex-col gap-1.5 pl-4 text-[0.8125rem] leading-relaxed text-text-secondary marker:text-text-tertiary">
        {recap.paragraphs
          .flatMap((p) => p.split(/(?<=\.)\s+(?=[A-Z0-9$])/))
          .slice(0, limit ?? Infinity)
          .map((line) => (
            <li key={line}>{line}</li>
          ))}
      </ul>
      <p className="mt-3 text-[max(11px,0.75rem)] text-text-tertiary">Drafted from this month&apos;s numbers. Check it before sending.</p>
    </section>
  );
}

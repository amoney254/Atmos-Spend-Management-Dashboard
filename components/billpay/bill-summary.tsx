"use client";

import { useMemo } from "react";
import { cn } from "@/lib/utils";
import { summarizeBill } from "@/lib/insights/bill-summary";
import type { Bill } from "@/lib/types";

/** The ΛTMOS summary card on an invoice: verdict, one-line read and the points behind it. */
export function BillSummaryCard({ bill, bills, vendorName }: { bill: Bill; bills: Bill[]; vendorName: string }) {
  const s = useMemo(() => summarizeBill(bill, bills, vendorName), [bill, bills, vendorName]);
  return (
    <section aria-label="Summary" className="info-surface rounded-[1.375rem] bg-surface-1 p-6 shadow-card" data-card="">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[1.0625rem] font-semibold tracking-[-0.01em] text-text-primary">Summary</h2>
        <span className={cn("text-[max(11px,0.75rem)]", s.tone === "warn" ? "rounded-full bg-accent-tint px-2.5 py-0.5 text-accent-ink" : "text-positive")}>{s.verdict}</span>
      </div>
      <p className="mt-3 text-[1.0625rem] text-text-primary font-semibold">{s.headline}.</p>
      {s.points.length > 0 && (
        <ul className="mt-2 flex flex-col gap-1 text-[0.8125rem] text-text-secondary">
          {s.points.map((p) => (
            <li key={p} className="flex gap-2">
              <span className="mt-[0.45rem] h-1 w-1 shrink-0 rounded-full bg-text-tertiary" aria-hidden />
              {p}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-[max(11px,0.75rem)] text-text-tertiary">Based on this vendor&apos;s past invoices, the purchase order and receiving.</p>
    </section>
  );
}

/** One line for a table row. */
export function BillSummaryLine({ bill, bills, vendorName }: { bill: Bill; bills: Bill[]; vendorName: string }) {
  const s = useMemo(() => summarizeBill(bill, bills, vendorName), [bill, bills, vendorName]);
  return (
    <span className={cn("mt-1 flex max-w-[24rem] items-center text-[max(11px,0.75rem)]", s.tone === "warn" ? "text-accent-ink" : "text-text-tertiary")} title={[s.headline, ...s.points].join("\n")}>
      <span className="truncate">{s.line}</span>
    </span>
  );
}

"use client";

import { useMemo } from "react";
import { formatDate, money } from "@/lib/format";
import { addDays } from "@/lib/dates";
import { TODAY } from "@/lib/seed/now";
import { currentApproverId } from "@/lib/logic/approvals";
import { txnMissing } from "@/lib/data/card";
import { useBills, useConnections, useVendors } from "@/lib/stores/billpay-store";
import { useCardTxns } from "@/lib/stores/card-store";
import { useLedger } from "@/lib/stores/derived";
import { useVirtualAccounts } from "@/lib/stores/payments-store";
import { useCardPolicyResults, useExpensePolicyResults } from "@/lib/stores/policy-store";
import { useMyPrefs } from "@/lib/notifications-store";
import { virtualAccountShortLabel } from "@/lib/data/banking";
import type { User } from "@/lib/types";

/** A sample daily digest built from today's seed data. Facts only. */
export function DigestPreview({ user, sections }: { user: User; sections: string[] }) {
  const bills = useBills();
  const vendors = useVendors();
  const txns = useCardTxns();
  const ledger = useLedger();
  const accounts = useVirtualAccounts();
  const connections = useConnections();
  const cardPolicy = useCardPolicyResults();
  const expensePolicy = useExpensePolicyResults();
  const { current: prefs } = useMyPrefs(user.id);
  const content = useMemo(() => {
    const vendor = (id: string | null) => vendors.find((v) => v.id === id)?.name ?? "Vendor";
    const mine = bills.filter((b) => currentApproverId(b) === user.id);
    const tomorrow = addDays(TODAY, 1);
    const going = ledger.filter((e) => e.status === "scheduled" && e.date >= TODAY && e.date <= tomorrow);
    const missing = txns.filter((t) => txnMissing(t).length > 0);
    const outside = [...cardPolicy.values()].filter((r) => r.status === "outside").length + [...expensePolicy.values()].filter((r) => r.status === "outside").length;
    const limits: Record<string, number> = { operating: prefs.thresholds["balance-low.operating"], payroll: prefs.thresholds["balance-low.payroll"], reserve: prefs.thresholds["balance-low.reserve"] };
    const low = accounts.filter((a) => a.availableBalance < (limits[a.purpose] ?? 0));
    const degraded = connections.filter((c) => c.status !== "connected");
    return {
      "Invoices waiting for you": mine.length ? [`${mine.length} invoices · ${money(mine.reduce((s, b) => s + b.total, 0))}`, ...mine.slice(0, 3).map((b) => `${vendor(b.vendorId)} ${b.invoiceNumber} · ${money(b.total)} · due ${formatDate(b.dueDate)}`)] : ["None"],
      "Payments going out today and tomorrow": going.length ? [`${going.length} payments · ${money(going.reduce((s, e) => s + e.amount, 0))}`, ...going.slice(0, 3).map((e) => `${e.counterparty} · ${money(e.amount)} · ${formatDate(e.date)}`)] : ["None"],
      "Card transactions missing items": [`${missing.length} transactions · ${money(missing.reduce((s, t) => s + t.amount, 0))}`],
      "Items outside policy": [`${outside} card transactions and expenses`],
      "Balances below threshold": low.length ? low.map((a) => `${virtualAccountShortLabel(a)} · ${money(a.availableBalance)}`) : ["None"],
      "Connection status": degraded.length ? degraded.map((c) => `${c.displayName ?? c.name} · ${c.statusNote ?? c.status}`) : ["All connected"],
    } as Record<string, string[]>;
  }, [bills, vendors, txns, ledger, accounts, connections, cardPolicy, expensePolicy, prefs.thresholds, user.id]);
  return (
    <div className="flex flex-col gap-4 text-[0.8125rem]" data-testid="digest-preview">
      <p className="text-[max(11px,0.75rem)] text-text-tertiary">
        To {user.email} · {formatDate(TODAY)}, {(() => {
          const [h, m] = prefs.digest.daily.time.split(":").map(Number);
          return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
        })()} ET
      </p>
      {sections.map((s) => (
        <section key={s} className="rounded-lg border border-border p-4">
          <h3 className="text-[0.8125rem] font-medium text-text-primary">{s}</h3>
          <ul className="mt-2 flex flex-col gap-1 text-text-secondary">
            {(content[s] ?? []).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </section>
      ))}
      {sections.length === 0 && <p className="text-text-secondary">No sections selected.</p>}
    </div>
  );
}

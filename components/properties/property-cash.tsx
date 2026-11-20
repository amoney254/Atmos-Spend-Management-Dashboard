"use client";

import { useMemo } from "react";
import Link from "next/link";
import { Card, CardTitle } from "@/components/primitives/card";
import { UsageBar } from "@/components/primitives/usage-bar";
import { DataTable, type Column } from "@/components/primitives/table";
import { SectionHeader } from "@/components/shared/page-header";
import { LedgerStatusPill } from "@/components/billpay/payments-out-view";
import { virtualAccountHref } from "@/components/payments/bank-accounts-view";
import { formatCurrency, formatDate, money } from "@/lib/format";
import { addDays } from "@/lib/dates";
import { TODAY } from "@/lib/seed/now";
import { weeklyCashOut } from "@/lib/data/cash";
import { CapsuleColumns, LAVENDER, Legend, ORANGE } from "@/components/charts/grammar";
import { METHOD_LABEL, billInScope } from "@/lib/data/bills";
import { PURPOSE_LABEL, accountLabel } from "@/lib/data/banking";
import { useBills } from "@/lib/stores/billpay-store";
import { useCardBalance, useFlexPaySummary, useLedger, useScheduledFlows } from "@/lib/stores/derived";
import { useVirtualAccounts } from "@/lib/stores/payments-store";
import type { LedgerEntry, Property } from "@/lib/types";

export function PropertyCash({ p }: { p: Property }) {
  const accounts = useVirtualAccounts();
  const mine = accounts.filter((a) => a.propertyCode === p.code);
  const flows = useScheduledFlows();
  const bills = useBills();
  const { loans } = useFlexPaySummary();
  const card = useCardBalance();
  const ledger = useLedger();
  const weeks = useMemo(() => weeklyCashOut(bills, loans, { amount: card.balance, dueDate: card.dueDate, shareByProperty: card.shareByProperty }, p.code, 6), [bills, loans, card, p.code]);
  const end4 = addDays(TODAY, 27);
  const byBill = new Map(bills.map((b) => [b.id, b]));
  const scheduled = ledger.filter((e) => e.status === "scheduled" && e.billId && (e.type === "ach-bill-payment" || e.type === "flexpay-disbursement" || e.type === "flexpay-repayment") && billInScope(byBill.get(e.billId)!, p.code)).sort((a, b) => a.date.localeCompare(b.date));
  const columns: Column<LedgerEntry>[] = [
    { key: "date", header: "Pays on", render: (e) => <span className="whitespace-nowrap">{formatDate(e.date)}</span>, sortValue: (e) => e.date },
    { key: "vendor", header: "Vendor", render: (e) => <span className="block min-w-[10rem]">{e.type === "flexpay-repayment" ? "ΛTMOS · FlexPay repayment" : e.counterparty}<span className="block text-[max(11px,0.75rem)] text-text-tertiary">{e.billId}</span></span>, sortValue: (e) => e.counterparty },
    { key: "method", header: "Method", render: (e) => <span className="whitespace-nowrap">{e.type === "flexpay-repayment" ? "FlexPay repayment" : e.method ? METHOD_LABEL[e.method] : "ACH"}</span> },
    { key: "from", header: "From account", render: (e) => <span className="whitespace-nowrap">{accountLabel(e.accountId, accounts, true)}</span> },
    { key: "amount", header: "Amount", align: "right", render: (e) => money(e.amount), sortValue: (e) => e.amount },
    { key: "status", header: "Status", render: (e) => <LedgerStatusPill status={e.status} /> },
  ];
  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {mine.map((a) => {
          const debits = flows.filter((f) => f.virtualAccountId === a.id && f.direction === "out" && f.date > TODAY && f.date <= end4).reduce((s, f) => s + f.amount, 0);
          return (
            <Card key={a.id} className="p-5" data-testid="property-account">
              <div className="flex items-start justify-between gap-2">
                <h2 className="text-[1.0625rem] font-semibold tracking-[-0.01em] text-text-primary">
                  {PURPOSE_LABEL[a.purpose]} <span className="tabular-nums text-text-tertiary">••{a.accountLast4}</span>
                </h2>
                <Link href={virtualAccountHref(a.id)} className="text-[max(11px,0.75rem)] text-text-secondary hover:text-text-primary">
                  Details
                </Link>
              </div>
              <p className="mt-3 text-[1.375rem] font-medium tabular-nums text-text-primary">{formatCurrency(a.balance)}</p>
              <div className="mt-4">
                {a.limits.dailyOutgoing !== null ? (
                  <>
                    <p className="mb-1.5 text-[max(11px,0.75rem)] text-text-secondary">
                      Today&apos;s outgoing · limit {formatCurrency(a.limits.dailyOutgoing)} per day, {formatCurrency(a.limits.perPayment ?? 0)} per payment
                    </p>
                    <UsageBar size="sm" used={a.usedToday} limit={a.limits.dailyOutgoing} showLabel ariaLabel={`${PURPOSE_LABEL[a.purpose]} outgoing today`} />
                  </>
                ) : (
                  <p className="text-[max(11px,0.75rem)] text-text-secondary">No vendor payments. Payroll debits only.</p>
                )}
              </div>
              <p className="mt-4 text-[max(11px,0.75rem)] text-text-tertiary">Scheduled debits, next 4 weeks</p>
              <p className="text-[0.8125rem] tabular-nums text-text-primary">{money(debits)}</p>
            </Card>
          );
        })}
      </div>
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <CardTitle>Weekly cash out</CardTitle>
          <Legend items={[{ label: "This week", color: ORANGE }, { label: "Scheduled", color: LAVENDER }]} />
        </div>
        <CapsuleColumns
          className="mt-6"
          height={150}
          ariaLabel={`Weekly cash out at ${p.name}: ${weeks.map((w) => `week of ${formatDate(w.weekStart)} ${formatCurrency(w.cashOut)}`).join("; ")}`}
          data={weeks.map((w, i) => ({
            key: w.weekStart,
            label: formatDate(w.weekStart),
            value: w.cashOut,
            state: i === 0 ? ("current" as const) : ("future" as const),
            valueLabel: formatCurrency(w.cashOut, { compact: true }).replace(/K$/, "k"),
            tooltip: { title: `Week of ${formatDate(w.weekStart)}`, amount: money(w.cashOut), fact: `ACH ${formatCurrency(w.ach, { compact: true })} · FlexPay ${formatCurrency(w.flexpayRepayments, { compact: true })} · Card ${formatCurrency(w.cardStatement, { compact: true })}` },
          }))}
        />
      </Card>
      <Card className="p-0">
        <SectionHeader title="Scheduled payments" description={`${scheduled.length} payments · ${money(scheduled.reduce((s, e) => s + e.amount, 0))}`} />
        <div className="mt-4">
          <DataTable ariaLabel="Scheduled payments" columns={columns} data={scheduled} rowKey={(e) => e.id} pageSize={25} initialSortKey="date" initialSortDir="asc" emptyMessage={`No scheduled payments at ${p.name}.`} />
        </div>
      </Card>
    </div>
  );
}

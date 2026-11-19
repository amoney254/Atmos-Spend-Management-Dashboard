"use client";

import { useMemo } from "react";
import Link from "next/link";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from "recharts";
import { Card } from "@/components/primitives/card";
import { UsageBar } from "@/components/primitives/usage-bar";
import { DataTable, type Column } from "@/components/primitives/table";
import { SectionHeader } from "@/components/shared/page-header";
import { ChartLegend, ChartTooltipBox } from "@/components/charts/chart-bits";
import { useChartColors } from "@/components/charts/use-chart-colors";
import { LedgerStatusPill } from "@/components/billpay/payments-out-view";
import { virtualAccountHref } from "@/components/payments/bank-accounts-view";
import { cn } from "@/lib/utils";
import { formatCurrency, formatDate, money } from "@/lib/format";
import { addDays } from "@/lib/dates";
import { TODAY } from "@/lib/seed/now";
import { COVERAGE_THRESHOLD, weeklyCashOut } from "@/lib/data/cash";
import { METHOD_LABEL, billInScope } from "@/lib/data/bills";
import { PURPOSE_LABEL, accountLabel } from "@/lib/data/banking";
import { useBills } from "@/lib/stores/billpay-store";
import { useCardBalance, useFlexPaySummary, useLedger, useScheduledFlows } from "@/lib/stores/derived";
import { useVirtualAccounts } from "@/lib/stores/payments-store";
import type { LedgerEntry, Property } from "@/lib/types";

const multiple = (v: number) => (Number.isFinite(v) ? `${v.toFixed(1)}×` : "—");

export function PropertyCash({ p }: { p: Property }) {
  const colors = useChartColors();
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
    { key: "vendor", header: "Vendor", render: (e) => <span className="block min-w-[160px]">{e.type === "flexpay-repayment" ? "Atmos · FlexPay repayment" : e.counterparty}<span className="block text-[12px] text-text-tertiary">{e.billId}</span></span>, sortValue: (e) => e.counterparty },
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
                <h2 className="text-[17px] font-semibold tracking-[-0.01em] text-text-primary">
                  {PURPOSE_LABEL[a.purpose]} <span className="tabular-nums text-text-tertiary">••{a.accountLast4}</span>
                </h2>
                <Link href={virtualAccountHref(a.id)} className="text-[12px] text-text-secondary hover:text-text-primary">
                  Details
                </Link>
              </div>
              <p className="mt-3 text-[22px] font-medium tabular-nums text-text-primary">{formatCurrency(a.balance)}</p>
              <div className="mt-4">
                {a.limits.dailyOutgoing !== null ? (
                  <>
                    <p className="mb-1.5 text-[12px] text-text-secondary">
                      Today&apos;s outgoing · limit {formatCurrency(a.limits.dailyOutgoing)} per day, {formatCurrency(a.limits.perPayment ?? 0)} per payment
                    </p>
                    <UsageBar size="sm" used={a.usedToday} limit={a.limits.dailyOutgoing} showLabel ariaLabel={`${PURPOSE_LABEL[a.purpose]} outgoing today`} />
                  </>
                ) : (
                  <p className="text-[12px] text-text-secondary">No vendor payments. ADP debits only.</p>
                )}
              </div>
              <p className="mt-4 text-[12px] text-text-tertiary">Scheduled debits, next 4 weeks</p>
              <p className="text-[13px] tabular-nums text-text-primary">{money(debits)}</p>
            </Card>
          );
        })}
      </div>
      <Card className="p-5">
        <h2 className="text-[17px] font-semibold tracking-[-0.01em] text-text-primary">Weekly cash out vs revenue on the books</h2>
        <div className="mt-3">
          <ChartLegend items={[{ label: "Revenue on the books", color: colors.borderStrong }, { label: "ACH bill payments", color: colors.primary }, { label: "FlexPay repayments", color: colors.comparison }, { label: "Card statement", color: colors.catOrange }]} />
        </div>
        <div className="mt-4 h-[260px]" role="img" aria-label={`Weekly cash out vs revenue on the books at ${p.name}: ${weeks.map((w) => `week of ${formatDate(w.weekStart)} cash out ${formatCurrency(w.cashOut)}, coverage ${multiple(w.coverage)}`).join("; ")}`}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={weeks.map((w) => ({ ...w, label: formatDate(w.weekStart) }))} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={4}>
              <CartesianGrid vertical={false} stroke={colors.gridline} />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: colors.axisText, fontSize: 11 }} tickFormatter={(v) => `Wk of ${v}`} />
              <YAxis tickLine={false} axisLine={false} width={56} tick={{ fill: colors.axisText, fontSize: 11 }} tickFormatter={(v) => formatCurrency(v, { compact: true })} />
              <RTooltip
                cursor={{ fill: colors.surface2 }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const w = payload[0].payload as (typeof weeks)[number];
                  return <ChartTooltipBox title={`Week of ${formatDate(w.weekStart)}`} rows={[{ label: "Revenue on the books", value: formatCurrency(w.revenueOnBooks) }, { label: "Cash out", value: formatCurrency(w.cashOut), strong: true }, { label: "Coverage", value: multiple(w.coverage), strong: true }]} />;
                }}
              />
              <Bar dataKey="revenueOnBooks" fill={colors.borderStrong} radius={[3, 3, 0, 0]} maxBarSize={32} />
              <Bar dataKey="ach" stackId="out" fill={colors.primary} maxBarSize={32} />
              <Bar dataKey="flexpayRepayments" stackId="out" fill={colors.comparison} maxBarSize={32} />
              <Bar dataKey="cardStatement" stackId="out" fill={colors.catOrange} radius={[3, 3, 0, 0]} maxBarSize={32} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-[12px]" aria-label="Coverage by week">
          {weeks.map((w) => (
            <li key={w.weekStart} className={cn("tabular-nums", w.coverage < COVERAGE_THRESHOLD ? "text-accent-ink" : "text-text-secondary")}>
              Wk of {formatDate(w.weekStart)} · {multiple(w.coverage)}
            </li>
          ))}
        </ul>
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

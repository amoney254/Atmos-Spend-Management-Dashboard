"use client";

import { UsageBar } from "@/components/primitives/usage-bar";
import { useMemo } from "react";
import Link from "next/link";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from "recharts";
import { Card, CardLabel } from "@/components/primitives/card";
import { PageBody, PageHeader, SectionHeader } from "@/components/shared/page-header";
import { ChartLegend, ChartTooltipBox } from "@/components/charts/chart-bits";
import { useChartColors } from "@/components/charts/use-chart-colors";
import { addDays, startOfWeek } from "@/lib/dates";
import { TODAY } from "@/lib/seed/now";
import { CARD_LIMIT, FLEXPAY_LIMIT, FLEXPAY_RATES } from "@/lib/config/credit";
import { formatCurrency, formatDate, formatPercent, money } from "@/lib/format";
import { sum } from "@/lib/data/bills";
import { useCardBalance, useFlexPaySummary, useRepayments } from "@/lib/stores/derived";
import { RepaymentsTable } from "@/components/payments/repayments-table";

function LimitCard({ title, limit, used, available, usedLabel, extra, href }: { title: string; limit: number; used: number; available: number; usedLabel: string; extra?: string; href: string }) {
  const pct = limit ? used / limit : 0;
  return (
    <Card className="min-w-0 flex-1 basis-[320px] p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-[13px] font-medium">{title}</h2>
        <Link href={href} className="text-[12px] text-text-secondary hover:text-text-primary">
          Details
        </Link>
      </div>
      <dl className="mt-4 grid grid-cols-3 gap-4">
        <div>
          <CardLabel>Limit</CardLabel>
          <dd className="mt-1 text-[18px] font-medium tabular-nums">{formatCurrency(limit, { compact: true })}</dd>
        </div>
        <div>
          <CardLabel>{usedLabel}</CardLabel>
          <dd className="mt-1 text-[18px] font-medium tabular-nums">{formatCurrency(used, { compact: true })}</dd>
        </div>
        <div>
          <CardLabel>Available</CardLabel>
          <dd className="mt-1 text-[18px] font-medium tabular-nums">{formatCurrency(available, { compact: true })}</dd>
        </div>
      </dl>
      <div className="mt-4">
        <UsageBar used={used} limit={limit} ariaLabel={`${title} utilization`} />
      </div>
      <p className="mt-1.5 text-[12px] text-text-secondary">{formatPercent(pct * 100)} used{extra ? ` · ${extra}` : ""}</p>
    </Card>
  );
}

export function CreditOverviewView() {
  const colors = useChartColors();
  const card = useCardBalance();
  const { outstanding, available, byProperty } = useFlexPaySummary();
  const repayments = useRepayments();
  const weeks = useMemo(() => {
    const first = startOfWeek(TODAY);
    return Array.from({ length: 13 }, (_, i) => {
      const s = addDays(first, i * 7);
      const e = addDays(s, 6);
      const inW = repayments.filter((r) => (r.status === "overdue" ? TODAY : r.dueDate) >= s && (r.status === "overdue" ? TODAY : r.dueDate) <= e);
      return { week: s, card: sum(inW.filter((r) => r.kind === "card").map((r) => r.amount)), flexpay: sum(inW.filter((r) => r.kind === "flexpay").map((r) => r.amount)) };
    });
  }, [repayments]);
  return (
    <PageBody>
      <PageHeader title="Credit" subtitle="Your Atmos Corporate Card and FlexPay limits, and what's due back." />
      <div className="flex flex-wrap gap-6">
        <LimitCard title="Atmos Corporate Card" limit={CARD_LIMIT} used={card.balance} available={card.available} usedLabel="Balance" href="/card/transactions" />
        <LimitCard title="FlexPay" limit={FLEXPAY_LIMIT} used={outstanding} available={available} usedLabel="Outstanding" extra={`30 days ${formatPercent(FLEXPAY_RATES[30] * 100, 2)} · 60 days ${formatPercent(FLEXPAY_RATES[60] * 100, 2)}`} href="/credit/flexpay" />
      </div>
      <Card className="p-0">
        <SectionHeader title="By property" description="Card spend this cycle and open FlexPay balance against each property's sub-limit." />
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-[13px]" aria-label="Credit by property">
            <thead>
              <tr className="border-b border-border text-left text-[11px] uppercase tracking-wider text-text-tertiary">
                <th scope="col" className="px-5 py-2.5 font-medium">Property</th>
                <th scope="col" className="px-5 py-2.5 font-medium">Card used / sub-limit</th>
                <th scope="col" className="px-5 py-2.5 font-medium">FlexPay balance / sub-limit</th>
              </tr>
            </thead>
            <tbody>
              {card.byProperty.map((c) => {
                const f = c.owner === "GROUP" ? null : byProperty[c.owner];
                return (
                  <tr key={c.owner} className="border-b border-border">
                    <th scope="row" className="px-5 py-3 text-left font-normal text-text-primary">
                      {c.name}
                    </th>
                    <td className="min-w-[240px] px-5 py-3">
                      <UsageBar size="sm" used={c.used} limit={c.limit} showLabel ariaLabel={`${c.name} card sub-limit`} />
                    </td>
                    <td className="min-w-[240px] px-5 py-3">{f ? <UsageBar size="sm" used={f.used} limit={f.limit} showLabel ariaLabel={`${c.name} FlexPay sub-limit`} /> : <span className="text-[12px] text-text-tertiary">Allocated bills count toward each property&apos;s share</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
      <Card className="p-5">
        <h2 className="text-[13px] font-medium">Repayments, next 90 days</h2>
        <div className="mt-3">
          <ChartLegend items={[{ label: "Card statements", color: colors.catOrange }, { label: "FlexPay repayments", color: colors.comparison }]} />
        </div>
        <div className="mt-4 h-[260px]" role="img" aria-label={`Weekly repayments for 13 weeks: ${weeks.filter((w) => w.card + w.flexpay > 0).map((w) => `week of ${formatDate(w.week)} ${formatCurrency(w.card + w.flexpay)}`).join(", ")}`}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={weeks} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke={colors.gridline} />
              <XAxis dataKey="week" tickLine={false} axisLine={false} tick={{ fill: colors.axisText, fontSize: 11 }} tickFormatter={(d) => formatDate(d)} />
              <YAxis tickLine={false} axisLine={false} width={56} tick={{ fill: colors.axisText, fontSize: 11 }} tickFormatter={(v) => formatCurrency(v, { compact: true })} />
              <RTooltip cursor={{ fill: colors.surface2 }} content={({ active, payload }) => (active && payload?.length ? <ChartTooltipBox title={`Week of ${formatDate(String(payload[0].payload.week))}`} rows={[{ label: "Card statements", value: money(Number(payload[0].payload.card)), color: colors.catOrange }, { label: "FlexPay repayments", value: money(Number(payload[0].payload.flexpay)), color: colors.comparison }]} /> : null)} />
              <Bar dataKey="card" stackId="r" fill={colors.catOrange} maxBarSize={32} />
              <Bar dataKey="flexpay" stackId="r" fill={colors.comparison} radius={[3, 3, 0, 0]} maxBarSize={32} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>
      <Card className="p-0">
        <SectionHeader title="Next 10 FlexPay repayments" />
        <div className="mt-4">
          <RepaymentsTable rows={repayments.filter((r) => r.kind === "flexpay").slice(0, 10)} />
        </div>
      </Card>
    </PageBody>
  );
}

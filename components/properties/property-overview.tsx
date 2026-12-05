"use client";

import { MonthRecapCard } from "@/components/shared/month-recap";
import { useRootScale } from "@/hooks/use-root-scale";

import { useMemo } from "react";
import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { Bar, CartesianGrid, Cell, ComposedChart, Line, LineChart, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from "recharts";
import { Card } from "@/components/primitives/card";
import { UsageBar } from "@/components/primitives/usage-bar";
import { EmptyState } from "@/components/primitives/empty-state";
import { DeltaLine, deltaToneForSign } from "@/components/primitives/delta";
import { TrendSparkline } from "@/components/primitives/trend-sparkline";
import { SectionHeader } from "@/components/shared/page-header";
import { StatRow, StatTile } from "@/components/shared/stat-tile";
import { BarRowList } from "@/components/bar-row-list";
import { ChartLegend, ChartTooltipBox } from "@/components/charts/chart-bits";
import { useChartColors } from "@/components/charts/use-chart-colors";
import { BillStatusPill } from "@/components/billpay/bill-pills";
import { virtualAccountHref } from "@/components/payments/bank-accounts-view";
import { cn } from "@/lib/utils";
import { formatCurrency, formatDate, formatNumber, formatPercent, formatSignedPercent, money } from "@/lib/format";
import { diffDays } from "@/lib/dates";
import { TODAY } from "@/lib/seed/now";
import type { DateRange } from "@/lib/date-range";
import { DEPARTMENTS, DEPARTMENT_LABEL } from "@/lib/config/usali";
import { occupancyForMonth } from "@/lib/seed/spend-history";
import { PURPOSE_LABEL, virtualAccountLabel } from "@/lib/data/banking";
import { routedAccountShortLabel } from "@/lib/logic/routing";
import { MONTH_START, PRIOR_MONTH, SERIES_MONTHS, cumulative, dailySpend, attentionBreakdown, availableRoomNights, budgetPerOccupiedRoom, costPerOccupiedRoom, historyFor, occupiedRoomNights, previousPeriod, projectMonth, rangeSpend, records, type AttentionItem, CLOSED_MONTH } from "@/lib/data/property-spend";
import { useCardBalance, useFlexPaySummary, useScheduledFlows } from "@/lib/stores/derived";
import { useVirtualAccounts } from "@/lib/stores/payments-store";
import { useSpendInputs } from "./use-property-data";
import { RecurringMark } from "@/components/expenses/recurring-bits";
import { useRecurringItems } from "@/lib/stores/recurring-store";
import { PROPERTY_COLUMN_INFO } from "./properties-view";
import type { Department, Property } from "@/lib/types";

const pct = (a: number, b: number) => (b ? ((a - b) / b) * 100 : 0);

function monthLabel(m: string) {
  return new Date(`${m}-15T12:00:00Z`).toLocaleString("en-US", { month: "short", timeZone: "UTC" });
}

function monthEnd(m: string) {
  const [y, mm] = m.split("-").map(Number);
  return `${m}-${String(new Date(Date.UTC(y, mm, 0)).getUTCDate()).padStart(2, "0")}`;
}

export function PropertyOverview({ p, range, isMtd, items }: { p: Property; range: DateRange; isMtd: boolean; items: AttentionItem[] }) {
  const scale = useRootScale();
  const colors = useChartColors();
  const inputs = useSpendInputs();
  const prev = previousPeriod(range.start, range.end, isMtd);
  const cur = useMemo(() => rangeSpend(p.code, inputs, range.start, range.end), [p.code, inputs, range.start, range.end]);
  const before = useMemo(() => rangeSpend(p.code, inputs, prev.start, prev.end), [p.code, inputs, prev.start, prev.end]);
  // Occupancy and cost per occupied room exist only for closed months (Sage
  // Intacct statistical accounts): the closed part of the range, or September
  // when the range is still open.
  const closedEnd = range.end < CLOSED_MONTH.end ? range.end : CLOSED_MONTH.end;
  const hasClosedDays = range.start <= closedEnd;
  const basisStart = hasClosedDays ? range.start : CLOSED_MONTH.start;
  const basisEnd = hasClosedDays ? closedEnd : CLOSED_MONTH.end;
  const basisLabel = basisStart === CLOSED_MONTH.start && basisEnd === CLOSED_MONTH.end ? CLOSED_MONTH.label : `${formatDate(basisStart)} – ${formatDate(basisEnd)}`;
  const basis = useMemo(() => rangeSpend(p.code, inputs, basisStart, basisEnd), [p.code, inputs, basisStart, basisEnd]);
  const nights = occupiedRoomNights(p, basisStart, basisEnd);
  const available = availableRoomNights(p, basisStart, basisEnd);
  const occupancy = available > 0 ? (nights / available) * 100 : 0;
  const cpor = costPerOccupiedRoom(basis.total, nights);
  const budget = budgetPerOccupiedRoom(p);
  const spendDelta = pct(cur.total, before.total);
  const cporDelta = pct(cpor, budget);

  // Last 12 months by source; October is month to date.
  const monthly = useMemo(() => {
    const history = historyFor(p.code);
    const oct = rangeSpend(p.code, inputs, MONTH_START, TODAY);
    return SERIES_MONTHS.map((m) => {
      const h = history.find((x) => x.month === m);
      const isCurrent = m === TODAY.slice(0, 7);
      const bills = isCurrent ? oct.bySource.bill : h?.bills ?? 0;
      const card = isCurrent ? oct.bySource.card : h?.card ?? 0;
      const expenses = isCurrent ? oct.bySource.expense : h?.expenses ?? 0;
      // No occupancy for the open month, so no cost per occupied room point for it.
      const n = isCurrent ? 0 : Math.round((p.rooms * occupancyForMonth(p, m) * Number(monthEnd(m).slice(8))) / 100);
      return { month: m, label: monthLabel(m), bills, card, expenses, total: bills + card + expenses, cpor: isCurrent ? null : costPerOccupiedRoom(bills + card + expenses, n), current: isCurrent };
    });
  }, [p, inputs]);

  // Spend by department, with each department's 12-month series.
  const deptRows = (() => {
    const history = historyFor(p.code);
    const oct = rangeSpend(p.code, inputs, MONTH_START, TODAY);
    return DEPARTMENTS.filter((d) => d !== "capex")
      .map((d: Department) => {
        const spend = basis.byDepartment[d] ?? 0;
        const deptBudget = Math.round(budgetPerOccupiedRoom(p, d) * nights * 100) / 100;
        const series = [...SERIES_MONTHS.slice(0, -1).map((m) => history.find((x) => x.month === m)?.byDepartment[d] ?? 0), projectMonth(oct.byDepartment[d] ?? 0)];
        return { d, spend, budget: deptBudget, variance: spend - deptBudget, variancePct: pct(spend, deptBudget), cpor: costPerOccupiedRoom(spend, nights), series };
      })
      .filter((r) => r.spend > 0 || r.budget > 0)
      .sort((a, b) => b.spend - a.spend);
  })();

  // Pace this month: cumulative October by day against September and the October budget.
  const pace = useMemo(() => {
    const oct = cumulative(dailySpend(records(inputs, MONTH_START, TODAY), p.code, MONTH_START, TODAY));
    const sep = cumulative(dailySpend(records(inputs, PRIOR_MONTH.start, PRIOR_MONTH.end), p.code, PRIOR_MONTH.start, PRIOR_MONTH.end));
    // Budget pace at the last closed month's occupancy (Sage Intacct); October's isn't known.
    const fullBudget = budgetPerOccupiedRoom(p) * ((p.rooms * occupancyForMonth(p, CLOSED_MONTH.start.slice(0, 7))) / 100) * 31;
    return Array.from({ length: 31 }, (_, i) => ({ day: i + 1, oct: oct[i] ?? null, sep: sep[i] ?? null, budget: Math.round(((fullBudget * (i + 1)) / 31) * 100) / 100 }));
  }, [inputs, p]);

  const recs = useMemo(() => records(inputs, range.start, range.end).filter((r) => r.owner === p.code), [inputs, range.start, range.end, p.code]);
  const recurring = useRecurringItems();
  const recurringFor = (name: string) => recurring.find((i) => i.name === name && i.status !== "ended" && (i.propertyCode === p.code || i.allocation?.splits.some((x) => x.propertyCode === p.code)));
  const vendors = useMemo(() => {
    const by = new Map<string, { amount: number; sources: Set<string> }>();
    for (const r of recs.filter((x) => !x.capex && x.source !== "expense")) {
      const v = by.get(r.name) ?? { amount: 0, sources: new Set<string>() };
      v.amount += r.amount;
      v.sources.add(r.source);
      by.set(r.name, v);
    }
    return [...by.entries()].sort((a, b) => b[1].amount - a[1].amount).slice(0, 5);
  }, [recs]);

  const capex = useMemo(() => {
    const ids = new Set(recs.filter((r) => r.capex && r.source === "bill").map((r) => r.id));
    return inputs.bills.filter((b) => ids.has(b.id));
  }, [recs, inputs.bills]);

  const accounts = useVirtualAccounts().filter((a) => a.propertyCode === p.code);
  const reserve = accounts.find((a) => a.purpose === "reserve");
  const flows = useScheduledFlows();
  const scheduledCapex = flows.filter((f) => f.virtualAccountId === reserve?.id && f.direction === "out").reduce((s, f) => s + f.amount, 0);
  const card = useCardBalance().byProperty.find((x) => x.owner === p.code)!;
  const flex = useFlexPaySummary().byProperty[p.code];
  const legend = [
    { label: "Invoices", color: colors.primary },
    { label: "Card", color: colors.comparison },
    { label: "Expenses", color: colors.catOrange },
    { label: "Cost per occupied room", color: colors.catPurple },
  ];

  return (
    <div className="flex flex-col gap-6">
      <StatRow>
        <StatTile
          label="Spend"
          value={formatCurrency(cur.total, { compact: true })}
          definition={PROPERTY_COLUMN_INFO.current.replace("so far in October", `for ${range.label.toLowerCase()}`).replace("Compared with September at the same day of the month.", "Compared with the previous period.")}
          delta={
            <DeltaLine value={spendDelta} tone={deltaToneForSign(spendDelta, true)} title="Lower than the previous period is better">
              {formatSignedPercent(spendDelta)} vs previous period
            </DeltaLine>
          }
        />
        <StatTile
          label="Cost per occupied room"
          value={formatCurrency(cpor, { cents: true })}
          definition="Operating spend divided by occupied room nights from Sage Intacct statistical accounts, compared with this property's budget. Occupancy exists only for closed months, so an open range uses the last closed month."
          caption={`${basisLabel} · From Sage Intacct`}
          delta={
            <DeltaLine value={cporDelta} tone={deltaToneForSign(cporDelta, true)} title="Lower than budget is better">
              {formatSignedPercent(cporDelta)} vs {formatCurrency(budget, { cents: true })} budget
            </DeltaLine>
          }
        />
        <StatTile label="Occupancy" value={formatPercent(occupancy)} definition="Occupied room nights divided by available room nights, from Sage Intacct statistical accounts for closed months." caption={`${basisLabel} · ${formatNumber(nights)} occupied room nights · From Sage Intacct`} />
        <StatTile label="Needs attention" value={String(items.length)} definition={PROPERTY_COLUMN_INFO.attention} caption={items.length ? attentionBreakdown(items) : "Nothing open"} />
      </StatRow>
      <MonthRecapCard scope={p.code} />

      <div className="flex flex-wrap items-stretch gap-6">
      <Card className="min-w-0 flex-[3] basis-[30rem] p-5">
        <h2 className="text-[1.0625rem] font-semibold tracking-[-0.01em] text-text-primary">Spend, last 12 months</h2>
        <div className="mt-3">
          <ChartLegend items={legend} />
        </div>
        <div
          className="mt-4 h-[18.75rem]"
          role="img"
          aria-label={`Monthly operating spend at ${p.name}, Nov 2025 to Oct 2026: ${monthly.map((m) => `${m.label} ${formatCurrency(m.total)}${m.current ? " to date" : ""}, ${m.cpor === null ? "no occupancy yet" : `${formatCurrency(m.cpor, { cents: true })} per occupied room`}`).join("; ")}`}
        >
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={monthly} margin={{ top: 8 * scale, right: 8 * scale, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke={colors.gridline} />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: colors.axisText, fontSize: Math.max(11, 11 * scale) }} />
              <YAxis yAxisId="spend" tickLine={false} axisLine={false} width={56 * scale} tick={{ fill: colors.axisText, fontSize: Math.max(11, 11 * scale) }} tickFormatter={(v) => formatCurrency(v, { compact: true })} />
              <YAxis yAxisId="cpor" orientation="right" tickLine={false} axisLine={false} width={48 * scale} tick={{ fill: colors.axisText, fontSize: Math.max(11, 11 * scale) }} tickFormatter={(v) => `$${Math.round(v)}`} />
              <RTooltip
                cursor={{ fill: colors.surface2 }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const m = payload[0].payload as (typeof monthly)[number];
                  return (
                    <ChartTooltipBox
                      title={`${m.label} ${m.month.slice(0, 4)}${m.current ? " · to date" : ""}`}
                      rows={[
                        { label: "Invoices", value: money(m.bills), color: colors.primary },
                        { label: "Card", value: money(m.card), color: colors.comparison },
                        { label: "Expenses", value: money(m.expenses), color: colors.catOrange },
                        { label: m.current ? "Spend to date" : "Spend", value: money(m.total), strong: true },
                        { label: "Cost per occupied room", value: m.cpor === null ? "From Sage Intacct after month end" : formatCurrency(m.cpor, { cents: true }), color: colors.catPurple },
                      ]}
                    />
                  );
                }}
              />
              {(["bills", "card", "expenses"] as const).map((k, i) => (
                <Bar key={k} yAxisId="spend" dataKey={k} stackId="s" fill={[colors.primary, colors.comparison, colors.catOrange][i]} radius={k === "expenses" ? [3, 3, 0, 0] : undefined} maxBarSize={32}>
                  {monthly.map((m) => (
                    <Cell key={m.month} fillOpacity={m.current ? 0.5 : 1} />
                  ))}
                </Bar>
              ))}
              <Line yAxisId="cpor" type="monotone" dataKey="cpor" stroke={colors.catPurple} strokeWidth={2} dot={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </Card>
      <Card className="min-w-0 flex-[2] basis-[20rem] p-5" data-testid="pace-chart">
        <h2 className="text-[1.0625rem] font-semibold tracking-[-0.01em] text-text-primary">Pace this month</h2>
        <div className="mt-3">
          <ChartLegend items={[{ label: "October", color: colors.primary }, { label: "September", color: colors.borderStrong, dashed: true }, { label: "October budget", color: colors.target, dashed: true }]} />
        </div>
        <div className="mt-4 h-[18.75rem]" role="img" aria-label={`Cumulative operating spend at ${p.name}: October 1–19 ${formatCurrency(pace[18]?.oct ?? 0)}, September 1–19 ${formatCurrency(pace[18]?.sep ?? 0)}, September full month ${formatCurrency(pace[29]?.sep ?? 0)}, October budget ${formatCurrency(pace[30].budget)}.`}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={pace} margin={{ top: 8 * scale, right: 8 * scale, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke={colors.gridline} />
              <XAxis dataKey="day" tickLine={false} axisLine={false} tick={{ fill: colors.axisText, fontSize: Math.max(11, 11 * scale) }} interval={4} />
              <YAxis tickLine={false} axisLine={false} width={56 * scale} tick={{ fill: colors.axisText, fontSize: Math.max(11, 11 * scale) }} tickFormatter={(v) => formatCurrency(v, { compact: true })} />
              <RTooltip
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const d = payload[0].payload as (typeof pace)[number];
                  return (
                    <ChartTooltipBox
                      title={`Day ${d.day}`}
                      rows={[
                        { label: `Oct ${d.day}`, value: d.oct === null ? "—" : money(d.oct), color: colors.primary },
                        { label: `Sep ${d.day}`, value: d.sep === null ? "—" : money(d.sep), color: colors.borderStrong },
                        { label: "October budget", value: money(d.budget), color: colors.target },
                      ]}
                    />
                  );
                }}
              />
              <Line type="linear" dataKey="budget" stroke={colors.target} strokeWidth={1.5} strokeDasharray="2 3" dot={false} isAnimationActive={false} />
              <Line type="monotone" dataKey="sep" stroke={colors.borderStrong} strokeWidth={1.5} strokeDasharray="5 4" dot={false} connectNulls={false} isAnimationActive={false} />
              <Line type="monotone" dataKey="oct" stroke={colors.primary} strokeWidth={2} dot={false} connectNulls={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Card>
      </div>

      <Card className="p-0">
        <SectionHeader title="Spend by department" description={`${range.label} · budget is the department's budgeted cost per occupied room times occupied room nights`} />
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-[0.8125rem]" aria-label="Spend by department">
            <thead>
              <tr className="border-b border-border text-left text-[max(11px,0.75rem)] font-normal text-text-tertiary">
                <th scope="col" className="px-5 py-2.5 font-normal">USALI department</th>
                <th scope="col" className="px-4 py-2.5 text-right font-normal">Spend</th>
                <th scope="col" className="px-4 py-2.5 text-right font-normal">Budget</th>
                <th scope="col" className="px-4 py-2.5 text-right font-normal">Variance</th>
                <th scope="col" className="px-4 py-2.5 text-right font-normal">Cost per occupied room</th>
                <th scope="col" className="px-4 py-2.5 font-normal">12 months</th>
              </tr>
            </thead>
            <tbody>
              {deptRows.map((r) => (
                <tr key={r.d} className="border-b border-border" style={{ height: "2.75rem" }}>
                  <td className="px-5 text-text-primary">{DEPARTMENT_LABEL[r.d]}</td>
                  <td className="px-4 text-right tabular-nums">{money(r.spend)}</td>
                  <td className="px-4 text-right tabular-nums text-text-secondary">{money(r.budget)}</td>
                  <td className={cn("px-4 text-right tabular-nums", r.variance > 0 ? "text-accent-ink" : "text-text-secondary")}>
                    {r.variance > 0 ? "+" : "−"}
                    {money(Math.abs(r.variance))} · {formatSignedPercent(r.variancePct)}
                  </td>
                  <td className="px-4 text-right tabular-nums">{formatCurrency(r.cpor, { cents: true })}</td>
                  <td className="px-4">
                    <TrendSparkline data={r.series} width={96} height={26} label={DEPARTMENT_LABEL[r.d]} betterWhen="lower" projectedLast periodLabel="over 12 months" valueFormatter={(v) => formatCurrency(v)} />
                  </td>
                </tr>
              ))}
              <tr className="bg-surface-2 font-normal" style={{ height: "2.75rem" }}>
                <td className="px-5">Total</td>
                <td className="px-4 text-right tabular-nums">{money(deptRows.reduce((s, r) => s + r.spend, 0))}</td>
                <td className="px-4 text-right tabular-nums">{money(deptRows.reduce((s, r) => s + r.budget, 0))}</td>
                <td className="px-4 text-right tabular-nums">{money(deptRows.reduce((s, r) => s + r.variance, 0))}</td>
                <td className="px-4 text-right tabular-nums">{formatCurrency(cpor, { cents: true })}</td>
                <td className="px-4" />
              </tr>
            </tbody>
          </table>
        </div>
      </Card>

      <div className="flex flex-wrap items-start gap-6">
        <Card className="min-w-0 flex-1 basis-[22.5rem] p-5">
          <h2 className="text-[1.0625rem] font-semibold tracking-[-0.01em] mb-4">Top vendors and merchants</h2>
          <BarRowList items={vendors.map(([name, v]) => ({ id: name, label: name, labelExtra: recurringFor(name) ? <RecurringMark item={recurringFor(name)!} /> : undefined, sublabel: v.sources.size > 1 ? "Both" : v.sources.has("bill") ? "Invoice" : "Card", value: v.amount, rightText: money(v.amount) }))} emptyText="No invoices or card spend in this range." />
        </Card>
      </div>

      <Card className="p-5">
        <h2 className="text-[1.0625rem] font-semibold tracking-[-0.01em] mb-4">Accounts and limits</h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {accounts.map((a) => (
            <Link key={a.id} href={virtualAccountHref(a.id)} className="rounded-lg border border-border p-4 hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30" aria-label={virtualAccountLabel(a)}>
              <p className="text-[max(11px,0.75rem)] text-text-tertiary">
                {PURPOSE_LABEL[a.purpose]} ••{a.accountLast4}
              </p>
              <p className="mt-1 text-[1.0625rem] font-semibold tabular-nums text-text-primary">{formatCurrency(a.balance)}</p>
            </Link>
          ))}
        </div>
        <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-2">
          <div>
            <p className="mb-1.5 text-[max(11px,0.75rem)] text-text-secondary">Card sub-limit used this cycle</p>
            <UsageBar used={card.used} limit={card.limit} showLabel ariaLabel={`${p.name} card sub-limit`} />
          </div>
          <div>
            <p className="mb-1.5 text-[max(11px,0.75rem)] text-text-secondary">FlexPay balance vs sub-limit</p>
            <UsageBar used={flex.used} limit={flex.limit} showLabel ariaLabel={`${p.name} FlexPay sub-limit`} />
          </div>
        </div>
      </Card>

      {capex.length > 0 && (
        <Card className="p-0" data-testid="capex-card">
          <SectionHeader title="Capital expenditures" description={`${range.label} · not included in operating spend`} />
          <ul className="mt-4 flex flex-col">
            {capex.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3 text-[0.8125rem]">
                <span className="min-w-0">
                  <Link href={`/billpay/bills/${b.id}`} className="text-text-primary underline-offset-2 hover:underline">
                    {inputs.vendors.find((v) => v.id === b.vendorId)?.name} {b.invoiceNumber}
                  </Link>
                  <span className="block text-[max(11px,0.75rem)] text-text-tertiary">
                    {b.description} · paid from {routedAccountShortLabel(b)}
                  </span>
                </span>
                <span className="flex items-center gap-3">
                  <BillStatusPill status={b.status} />
                  <span className="tabular-nums text-text-primary">{money(b.total)}</span>
                </span>
              </li>
            ))}
            <li className="flex flex-wrap justify-between gap-3 border-t border-border bg-surface-2 px-5 py-3 text-[0.8125rem] font-normal">
              <span>Total {money(capex.reduce((s, b) => s + b.total, 0))}</span>
              {reserve && <span className="tabular-nums">Reserve after scheduled capex {money(reserve.balance - scheduledCapex)}</span>}
            </li>
          </ul>
        </Card>
      )}

      <Card className="p-0">
        <SectionHeader title="Needs attention" description={items.length ? attentionBreakdown(items) : undefined} />
        {items.length === 0 ? (
          <div className="mt-2">
            <EmptyState bare icon={CheckCircle2} title={`Nothing needs attention at ${p.name}.`} />
          </div>
        ) : (
          <ul className="mt-4 flex flex-col" aria-label="Needs attention">
            {items.map((i) => (
              <li key={`${i.kind}-${i.id}`}>
                <Link href={i.href} className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3 text-[0.8125rem] hover:bg-surface-2">
                  <span className="min-w-0">
                    <span className="text-text-primary">{i.description}</span>
                    <span className="block text-[max(11px,0.75rem)] text-text-tertiary">
                      {i.kind === "bill" ? "Invoice" : i.kind === "card" ? "Card transaction" : "Expense"} · {i.detail}
                    </span>
                  </span>
                  <span className="flex items-center gap-4 tabular-nums">
                    <span className="text-text-primary">{money(i.amount)}</span>
                    <span className="w-16 text-right text-[max(11px,0.75rem)] text-text-tertiary">{diffDays(i.date, TODAY)}d old</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

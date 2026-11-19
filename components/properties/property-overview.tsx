"use client";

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
import { connectionHref } from "@/components/settings/connections-panel";
import { cn } from "@/lib/utils";
import { formatAgo, formatCurrency, formatDate, formatNumber, formatPercent, formatSignedPercent, money } from "@/lib/format";
import { diffDays } from "@/lib/dates";
import { TODAY } from "@/lib/seed/now";
import type { DateRange } from "@/lib/date-range";
import { DEPARTMENTS, DEPARTMENT_LABEL } from "@/lib/config/usali";
import { CONNECTIONS } from "@/lib/seed/connections";
import { occupancyForMonth } from "@/lib/seed/spend-history";
import { PURPOSE_LABEL, virtualAccountLabel } from "@/lib/data/banking";
import { routedAccountShortLabel } from "@/lib/logic/routing";
import { MONTH_START, PRIOR_MONTH, SERIES_MONTHS, cumulative, dailySpend, attentionBreakdown, availableRoomNights, budgetPerOccupiedRoom, costPerOccupiedRoom, historyFor, occupiedRoomNights, previousPeriod, projectMonth, rangeSpend, records, type AttentionItem } from "@/lib/data/property-spend";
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
  const colors = useChartColors();
  const inputs = useSpendInputs();
  const prev = previousPeriod(range.start, range.end, isMtd);
  const cur = useMemo(() => rangeSpend(p.code, inputs, range.start, range.end), [p.code, inputs, range.start, range.end]);
  const before = useMemo(() => rangeSpend(p.code, inputs, prev.start, prev.end), [p.code, inputs, prev.start, prev.end]);
  const nights = occupiedRoomNights(p, range.start, range.end);
  const available = availableRoomNights(p, range.start, range.end);
  const occupancy = available > 0 ? (nights / available) * 100 : 0;
  const cpor = costPerOccupiedRoom(cur.total, nights);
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
      const n = isCurrent ? occupiedRoomNights(p, MONTH_START, TODAY) : Math.round((p.rooms * occupancyForMonth(p, m) * Number(monthEnd(m).slice(8))) / 100);
      return { month: m, label: monthLabel(m), bills, card, expenses, total: bills + card + expenses, cpor: costPerOccupiedRoom(bills + card + expenses, n), current: isCurrent };
    });
  }, [p, inputs]);

  // Spend by department, with each department's 12-month series.
  const deptRows = (() => {
    const history = historyFor(p.code);
    const oct = rangeSpend(p.code, inputs, MONTH_START, TODAY);
    return DEPARTMENTS.filter((d) => d !== "capex")
      .map((d: Department) => {
        const spend = cur.byDepartment[d] ?? 0;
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
    const fullBudget = budgetPerOccupiedRoom(p) * ((p.rooms * p.occupancyMtd) / 100) * 31;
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
    return [...by.entries()].sort((a, b) => b[1].amount - a[1].amount).slice(0, 8);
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
  const pms = CONNECTIONS.find((c) => c.name === p.pms)!;
  const micros = CONNECTIONS.find((c) => c.id === "micros")!;
  const groups30 = p.groupsOnBooks.filter((g) => g.arrival >= TODAY && diffDays(TODAY, g.arrival) <= 30);
  const legend = [
    { label: "Bills", color: colors.primary },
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
          definition="Operating spend for the range divided by occupied room nights from the PMS, compared with this property's budget."
          delta={
            <DeltaLine value={cporDelta} tone={deltaToneForSign(cporDelta, true)} title="Lower than budget is better">
              {formatSignedPercent(cporDelta)} vs {formatCurrency(budget, { cents: true })} budget
            </DeltaLine>
          }
        />
        <StatTile label="Occupancy" value={formatPercent(occupancy)} definition="Occupied room nights divided by available room nights for the range, from the PMS." caption={`${formatNumber(nights)} occupied room nights · ${p.pms}`} />
        <StatTile label="Needs attention" value={String(items.length)} definition={PROPERTY_COLUMN_INFO.attention} caption={items.length ? attentionBreakdown(items) : "Nothing open"} />
      </StatRow>

      <div className="flex flex-wrap items-stretch gap-6">
      <Card className="min-w-0 flex-[3] basis-[480px] p-5">
        <h2 className="text-[17px] font-semibold tracking-[-0.01em] text-text-primary">Spend, last 12 months</h2>
        <div className="mt-3">
          <ChartLegend items={legend} />
        </div>
        <div
          className="mt-4 h-[300px]"
          role="img"
          aria-label={`Monthly operating spend at ${p.name}, Nov 2025 to Oct 2026: ${monthly.map((m) => `${m.label} ${formatCurrency(m.total)}${m.current ? " to date" : ""}, ${formatCurrency(m.cpor, { cents: true })} per occupied room`).join("; ")}`}
        >
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={monthly} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke={colors.gridline} />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: colors.axisText, fontSize: 11 }} />
              <YAxis yAxisId="spend" tickLine={false} axisLine={false} width={56} tick={{ fill: colors.axisText, fontSize: 11 }} tickFormatter={(v) => formatCurrency(v, { compact: true })} />
              <YAxis yAxisId="cpor" orientation="right" tickLine={false} axisLine={false} width={48} tick={{ fill: colors.axisText, fontSize: 11 }} tickFormatter={(v) => `$${Math.round(v)}`} />
              <RTooltip
                cursor={{ fill: colors.surface2 }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const m = payload[0].payload as (typeof monthly)[number];
                  return (
                    <ChartTooltipBox
                      title={`${m.label} ${m.month.slice(0, 4)}${m.current ? " · to date" : ""}`}
                      rows={[
                        { label: "Bills", value: money(m.bills), color: colors.primary },
                        { label: "Card", value: money(m.card), color: colors.comparison },
                        { label: "Expenses", value: money(m.expenses), color: colors.catOrange },
                        { label: m.current ? "Spend to date" : "Spend", value: money(m.total), strong: true },
                        { label: "Cost per occupied room", value: formatCurrency(m.cpor, { cents: true }), color: colors.catPurple },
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
      <Card className="min-w-0 flex-[2] basis-[320px] p-5" data-testid="pace-chart">
        <h2 className="text-[17px] font-semibold tracking-[-0.01em] text-text-primary">Pace this month</h2>
        <div className="mt-3">
          <ChartLegend items={[{ label: "October", color: colors.primary }, { label: "September", color: colors.borderStrong, dashed: true }, { label: "October budget", color: colors.target, dashed: true }]} />
        </div>
        <div className="mt-4 h-[300px]" role="img" aria-label={`Cumulative operating spend at ${p.name}: October 1–19 ${formatCurrency(pace[18]?.oct ?? 0)}, September 1–19 ${formatCurrency(pace[18]?.sep ?? 0)}, September full month ${formatCurrency(pace[29]?.sep ?? 0)}, October budget ${formatCurrency(pace[30].budget)}.`}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={pace} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke={colors.gridline} />
              <XAxis dataKey="day" tickLine={false} axisLine={false} tick={{ fill: colors.axisText, fontSize: 11 }} interval={4} />
              <YAxis tickLine={false} axisLine={false} width={56} tick={{ fill: colors.axisText, fontSize: 11 }} tickFormatter={(v) => formatCurrency(v, { compact: true })} />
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
          <table className="w-full text-[13px]" aria-label="Spend by department">
            <thead>
              <tr className="border-b border-border text-left text-[12px] font-normal text-text-tertiary">
                <th scope="col" className="px-5 py-2.5 font-medium">USALI department</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">Spend</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">Budget</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">Variance</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">Cost per occupied room</th>
                <th scope="col" className="px-4 py-2.5 font-medium">12 months</th>
              </tr>
            </thead>
            <tbody>
              {deptRows.map((r) => (
                <tr key={r.d} className="border-b border-border" style={{ height: 44 }}>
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
              <tr className="bg-surface-2 font-medium" style={{ height: 44 }}>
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
        <Card className="min-w-0 flex-1 basis-[360px] p-5">
          <h2 className="text-[17px] font-semibold tracking-[-0.01em] mb-4">Top vendors and merchants</h2>
          <BarRowList items={vendors.map(([name, v]) => ({ id: name, label: name, labelExtra: recurringFor(name) ? <RecurringMark item={recurringFor(name)!} /> : undefined, sublabel: v.sources.size > 1 ? "Both" : v.sources.has("bill") ? "Bill" : "Card", value: v.amount, rightText: money(v.amount) }))} emptyText="No bills or card spend in this range." />
        </Card>
        <Card className="min-w-0 flex-1 basis-[360px] p-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h2 className="text-[17px] font-semibold tracking-[-0.01em] text-text-primary">From the PMS</h2>
            <Link href={connectionHref(p.pms)} className="text-[12px] text-text-tertiary hover:text-text-secondary hover:underline">
              {p.pms} · synced {formatAgo(pms.lastSyncAt)}
            </Link>
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-4">
            <div>
              <dt className="text-[12px] text-text-tertiary">Occupancy, next 7 days</dt>
              <dd className="mt-0.5 text-[18px] font-medium tabular-nums">{formatPercent(p.occupancyNext7)}</dd>
              <dd className="text-[12px] text-text-secondary">Typical October {formatPercent(p.typicalOccupancyOctober)}</dd>
            </div>
            <div>
              <dt className="text-[12px] text-text-tertiary">Groups, next 30 days</dt>
              <dd className="mt-0.5 text-[18px] font-medium tabular-nums">{groups30.length}</dd>
              <dd className="text-[12px] text-text-secondary">{formatNumber(groups30.reduce((s, g) => s + g.roomsPerNight * Math.max(1, diffDays(g.arrival, g.departure)), 0))} group room nights</dd>
            </div>
          </dl>
          {groups30.length > 0 && (
            <ul className="mt-4 flex flex-col gap-2 rounded-lg bg-surface-2 p-3 text-[13px]">
              {groups30.map((g) => (
                <li key={g.name} className="flex flex-wrap justify-between gap-2">
                  <span className="text-text-primary">{g.name}</span>
                  <span className="tabular-nums text-text-secondary">
                    {g.roomsPerNight} rooms · {formatDate(g.arrival)}–{formatDate(g.departure)}
                    {g.banquetCovers > 0 && ` · ${formatNumber(g.banquetCovers)} banquet covers`}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-4">
            <p className="mb-1 flex justify-between text-[12px] text-text-tertiary">
              <span>Covers by outlet, last 14 days</span>
              <Link href={connectionHref("Micros")} className="hover:text-text-secondary hover:underline">
                Micros POS · synced {formatAgo(micros.lastSyncAt)}
              </Link>
            </p>
            <ul className="flex flex-col gap-1 text-[13px]">
              {p.outlets.map((o) => (
                <li key={o.id} className="flex justify-between">
                  <span className="text-text-primary">{o.name}</span>
                  <span className="tabular-nums text-text-secondary">{formatNumber(o.coversLast14Days)}</span>
                </li>
              ))}
            </ul>
          </div>
        </Card>
      </div>

      <Card className="p-5">
        <h2 className="text-[17px] font-semibold tracking-[-0.01em] mb-4">Accounts and limits</h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {accounts.map((a) => (
            <Link key={a.id} href={virtualAccountHref(a.id)} className="rounded-lg border border-border p-4 hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30" aria-label={virtualAccountLabel(a)}>
              <p className="text-[12px] text-text-tertiary">
                {PURPOSE_LABEL[a.purpose]} ••{a.accountLast4}
              </p>
              <p className="mt-1 text-[18px] font-medium tabular-nums text-text-primary">{formatCurrency(a.balance)}</p>
            </Link>
          ))}
        </div>
        <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-2">
          <div>
            <p className="mb-1.5 text-[12px] text-text-secondary">Card sub-limit used this cycle</p>
            <UsageBar used={card.used} limit={card.limit} showLabel ariaLabel={`${p.name} card sub-limit`} />
          </div>
          <div>
            <p className="mb-1.5 text-[12px] text-text-secondary">FlexPay balance vs sub-limit</p>
            <UsageBar used={flex.used} limit={flex.limit} showLabel ariaLabel={`${p.name} FlexPay sub-limit`} />
          </div>
        </div>
      </Card>

      {capex.length > 0 && (
        <Card className="p-0" data-testid="capex-card">
          <SectionHeader title="Capital expenditures" description={`${range.label} · not included in operating spend`} />
          <ul className="mt-4 flex flex-col">
            {capex.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3 text-[13px]">
                <span className="min-w-0">
                  <Link href={`/billpay/bills/${b.id}`} className="text-text-primary underline-offset-2 hover:underline">
                    {inputs.vendors.find((v) => v.id === b.vendorId)?.name} {b.invoiceNumber}
                  </Link>
                  <span className="block text-[12px] text-text-tertiary">
                    {b.description} · paid from {routedAccountShortLabel(b)}
                  </span>
                </span>
                <span className="flex items-center gap-3">
                  <BillStatusPill status={b.status} />
                  <span className="tabular-nums text-text-primary">{money(b.total)}</span>
                </span>
              </li>
            ))}
            <li className="flex flex-wrap justify-between gap-3 border-t border-border bg-surface-2 px-5 py-3 text-[13px] font-medium">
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
                <Link href={i.href} className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3 text-[13px] hover:bg-surface-2">
                  <span className="min-w-0">
                    <span className="text-text-primary">{i.description}</span>
                    <span className="block text-[12px] text-text-tertiary">
                      {i.kind === "bill" ? "Bill" : i.kind === "card" ? "Card transaction" : "Expense"} · {i.detail}
                    </span>
                  </span>
                  <span className="flex items-center gap-4 tabular-nums">
                    <span className="text-text-primary">{money(i.amount)}</span>
                    <span className="w-16 text-right text-[12px] text-text-tertiary">{diffDays(i.date, TODAY)}d old</span>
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

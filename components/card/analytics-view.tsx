"use client";

import { useMemo, useState } from "react";
import { Area, Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from "recharts";
import { Card } from "@/components/primitives/card";
import { Select } from "@/components/primitives/input";
import { DeltaLine } from "@/components/primitives/delta";
import { PageBody, PageHeader } from "@/components/shared/page-header";
import { StatRow, StatTile } from "@/components/shared/stat-tile";
import { DateRangePill } from "@/components/shared/date-range-pill";
import { PropertyScopePill, usePropertyScope } from "@/components/shared/property-scope-pill";
import { BarRowList } from "@/components/bar-row-list";
import { ChartLegend, ChartTooltipBox } from "@/components/charts/chart-bits";
import { categoryPalette, useChartColors } from "@/components/charts/use-chart-colors";
import { useQueryState } from "@/hooks/use-query-state";
import { cn } from "@/lib/utils";
import { addDays, diffDays, startOfWeek, type ISODate } from "@/lib/dates";
import { TODAY } from "@/lib/seed/now";
import { mulberry32 } from "@/lib/seed/rng";
import { DATE_RANGE_KEYS, dateRangeFor, type DateRangeKey } from "@/lib/date-range";
import { formatCurrency, formatDate, formatSignedPercent, money } from "@/lib/format";
import { CARD_CATEGORIES, CASH_BACK_ARCHIVE_2026, matchesCardKind } from "@/lib/data/card";
import { PROPERTIES } from "@/lib/data/properties";
import { sum } from "@/lib/data/bills";
import { useCards, useCardTxns, useStatements } from "@/lib/stores/card-store";
import { useCardPolicyResults } from "@/lib/stores/policy-store";
import type { CardTransaction } from "@/lib/types";

type Interval = "daily" | "weekly" | "monthly";
type Compare = "previous" | "last-year";

function bucketOf(date: ISODate, interval: Interval): ISODate {
  if (interval === "daily") return date;
  if (interval === "weekly") return startOfWeek(date);
  return `${date.slice(0, 7)}-01`;
}

/** Daily spend from the same period last year (statement archive), seeded per day. */
function lastYearDaily(date: ISODate, current: number): number {
  let h = 11;
  for (const c of date) h = (h * 31 + c.charCodeAt(0)) | 0;
  const r = mulberry32(h);
  return current * (0.82 + r() * 0.22);
}

export function AnalyticsView() {
  const colors = useChartColors();
  const palette = categoryPalette(colors);
  const txns = useCardTxns();
  const cards = useCards();
  const { scope } = usePropertyScope();
  const [rangeKey, setRange] = useQueryState<DateRangeKey>("range", "mtd", DATE_RANGE_KEYS);
  const [interval, setInterval] = useQueryState<Interval>("interval", "daily", ["daily", "weekly", "monthly"]);
  const [chartType, setChartType] = useQueryState<"line" | "bar">("chart", "line", ["line", "bar"]);
  const [compare, setCompare] = useQueryState<Compare>("compare", "previous", ["previous", "last-year"]);
  const [cardKind, setCardKind] = useQueryState<"" | "physical" | "virtual">("cardType", "", ["", "physical", "virtual"]);
  const [merchantPeriod, setMerchantPeriod] = useState<"range" | "90d">("range");
  const range = dateRangeFor(rangeKey, TODAY);
  const len = diffDays(range.start, range.end) + 1;
  const prevStart = addDays(range.start, -len);
  const prevEnd = addDays(range.start, -1);

  const cardById = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  const live = useMemo(() => txns.filter((t) => t.status !== "declined" && (!scope || t.propertyCode === scope) && matchesCardKind(cardKind, cardById.get(t.cardId))), [txns, scope, cardKind, cardById]);
  const inRange = (t: CardTransaction, s: ISODate, e: ISODate) => t.date >= s && t.date <= e;
  const cur = live.filter((t) => inRange(t, range.start, range.end));
  const prev = live.filter((t) => inRange(t, prevStart, prevEnd));
  const categories = CARD_CATEGORIES.filter((c) => cur.some((t) => t.category === c));

  // Cumulative spend by category per bucket, with the comparison period's cumulative total.
  const series = useMemo(() => {
    const buckets: ISODate[] = [];
    for (let d = range.start; d <= range.end; d = addDays(d, 1)) {
      const b = bucketOf(d, interval);
      if (!buckets.includes(b)) buckets.push(b);
    }
    const running: Record<string, number> = {};
    let compRunning = 0;
    return buckets.map((b, i) => {
      const nextB = buckets[i + 1];
      const inBucket = (d: ISODate) => bucketOf(d, interval) === b && (!nextB || d < nextB);
      for (const c of categories) running[c] = (running[c] ?? 0) + sum(cur.filter((t) => t.category === c && inBucket(t.date)).map((t) => t.amount));
      const offset = diffDays(range.start, b);
      const endOffset = nextB ? diffDays(range.start, nextB) - 1 : len - 1;
      let comp = 0;
      for (let o = Math.max(0, offset); o <= endOffset; o++) {
        const d = addDays(range.start, o);
        if (compare === "previous") comp += sum(prev.filter((t) => t.date === addDays(prevStart, o)).map((t) => t.amount));
        else comp += lastYearDaily(d, sum(cur.filter((t) => t.date === d).map((t) => t.amount)));
      }
      compRunning += comp;
      return { bucket: b, ...Object.fromEntries(categories.map((c) => [c, Math.round(running[c] * 100) / 100])), comparison: Math.round(compRunning * 100) / 100 };
    });
  }, [cur, prev, categories, interval, range.start, range.end, len, compare, prevStart]);

  const spend = sum(cur.map((t) => t.amount));
  const prevSpend = compare === "previous" ? sum(prev.map((t) => t.amount)) : series[series.length - 1]?.comparison ?? 0;
  const cashBack = sum(cur.map((t) => t.cashBack));
  const statements = useStatements();
  const cashBackYtd = CASH_BACK_ARCHIVE_2026 + sum(statements.filter((st) => st.periodStart.startsWith(TODAY.slice(0, 4))).map((st) => st.cashBack));
  const delta = prevSpend ? ((spend - prevSpend) / prevSpend) * 100 : 0;
  const policy = useCardPolicyResults();
  const outsideMonth = live.filter((t) => t.date.startsWith(TODAY.slice(0, 7)) && policy.get(t.id)?.status === "outside");
  const kindCards = cards.filter((c) => matchesCardKind(cardKind, c) && (!scope || c.propertyCode === scope));
  const activeCards = kindCards.filter((c) => c.status === "active").length;

  const merchantTxns = merchantPeriod === "range" ? cur : live.filter((t) => inRange(t, addDays(TODAY, -89), TODAY));
  const merchants = [...merchantTxns.reduce((m, t) => m.set(t.merchant, (m.get(t.merchant) ?? 0) + t.amount), new Map<string, number>()).entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const byProperty = PROPERTIES.map((p) => ({ p, v: sum(cur.filter((t) => t.propertyCode === p.code).map((t) => t.amount)) })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
  const compLabel = compare === "previous" ? "Previous period" : "Same period last year";
  const summary = `Cumulative card spend by category, ${range.label.toLowerCase()}: ${formatCurrency(spend)} against ${formatCurrency(prevSpend)} for the ${compLabel.toLowerCase()}. ` + categories.map((c) => `${c} ${formatCurrency(sum(cur.filter((t) => t.category === c).map((t) => t.amount)))}`).join(", ");

  return (
    <PageBody>
      <PageHeader title="Analytics" subtitle="Where card spend goes and what it earns back." right={<PropertyScopePill />} />
      <div className="flex flex-wrap items-center gap-3">
        <DateRangePill value={rangeKey} onChange={setRange} />
        <Select aria-label="Interval" value={interval} onChange={(e) => setInterval(e.target.value as Interval)}>
          <option value="daily">Daily</option>
          <option value="weekly">Weekly</option>
          <option value="monthly">Monthly</option>
        </Select>
        <div role="radiogroup" aria-label="Chart type" className="flex rounded-lg border border-border-strong p-0.5">
          {(["line", "bar"] as const).map((c) => (
            <button key={c} type="button" role="radio" aria-checked={chartType === c} onClick={() => setChartType(c)} className={cn("rounded-md px-3 py-1 text-[12px]", chartType === c ? "bg-text-primary text-white" : "text-text-secondary hover:text-text-primary")}>
              {c === "line" ? "Line" : "Bar"}
            </button>
          ))}
        </div>
        <Select aria-label="Card type" value={cardKind} onChange={(e) => setCardKind(e.target.value as "" | "physical" | "virtual")}>
          <option value="">All card types</option>
          <option value="physical">Physical</option>
          <option value="virtual">Virtual</option>
        </Select>
        <Select aria-label="Compare to" value={compare} onChange={(e) => setCompare(e.target.value as Compare)}>
          <option value="previous">Compare to previous period</option>
          <option value="last-year">Compare to same period last year</option>
        </Select>
      </div>
      <StatRow>
        <StatTile
          label={`Spend, ${range.label.toLowerCase()}`}
          value={formatCurrency(spend, { compact: true })}
          delta={
            <DeltaLine value={delta} tone="neutral">
              {formatSignedPercent(delta)} vs {compLabel.toLowerCase()}
            </DeltaLine>
          }
        />
        <StatTile label="Cash back received" value={formatCurrency(cashBack, { cents: true })} caption={`Year to date ${formatCurrency(cashBackYtd, { cents: true })}`} />
        <StatTile label="Active cards" value={String(activeCards)} caption={`${kindCards.filter((c) => c.status === "frozen").length} frozen`} />
        <StatTile label="Outside policy" value={String(outsideMonth.length)} caption={`${money(sum(outsideMonth.map((t) => t.amount)))} this month`} />
      </StatRow>
      <Card className="p-5">
        <h2 className="text-[13px] font-medium">Cumulative spend by category</h2>
        <div className="mt-3">
          <ChartLegend items={[...categories.map((c, i) => ({ label: c, color: palette[i % palette.length] })), { label: compLabel, color: colors.textSecondary, dashed: true }]} />
        </div>
        <div className="mt-4 h-[320px]" role="img" aria-label={summary}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={series} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke={colors.gridline} />
              <XAxis dataKey="bucket" tickLine={false} axisLine={false} tick={{ fill: colors.axisText, fontSize: 11 }} tickFormatter={(d) => (interval === "monthly" ? formatDate(d).split(" ")[0] : formatDate(d))} minTickGap={24} />
              <YAxis tickLine={false} axisLine={false} width={56} tick={{ fill: colors.axisText, fontSize: 11 }} tickFormatter={(v) => formatCurrency(v, { compact: true })} />
              <RTooltip
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const row = payload[0].payload as Record<string, number | string>;
                  const b = String(row.bucket);
                  const compDate = compare === "previous" ? addDays(prevStart, diffDays(range.start, b)) : addDays(b, -365);
                  return (
                    <ChartTooltipBox
                      title={formatDate(b)}
                      rows={[
                        ...categories.map((c, i) => ({ label: c, value: money(Number(row[c] ?? 0)), color: palette[i % palette.length] })),
                        { label: "Total", value: money(categories.reduce((s, c) => s + Number(row[c] ?? 0), 0)), strong: true },
                        { label: `${compLabel} · ${formatDate(compDate)}`, value: money(Number(row.comparison)), color: colors.textSecondary },
                      ]}
                    />
                  );
                }}
              />
              {categories.map((c, i) =>
                chartType === "line" ? (
                  <Area key={c} type="monotone" dataKey={c} stackId="cat" stroke={palette[i % palette.length]} fill={palette[i % palette.length]} fillOpacity={0.35} strokeWidth={1.5} isAnimationActive={false} />
                ) : (
                  <Bar key={c} dataKey={c} stackId="cat" fill={palette[i % palette.length]} isAnimationActive={false} />
                )
              )}
              <Line type="monotone" dataKey="comparison" stroke={colors.textSecondary} strokeDasharray="4 4" dot={false} strokeWidth={1.5} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </Card>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="text-[13px] font-medium">Top 5 merchants</h2>
            <Select aria-label="Merchant period" className="h-8" value={merchantPeriod} onChange={(e) => setMerchantPeriod(e.target.value as "range" | "90d")}>
              <option value="range">{range.label}</option>
              <option value="90d">Last 90 days</option>
            </Select>
          </div>
          <BarRowList items={merchants.map(([m, v]) => ({ id: m, label: m, value: v, rightText: money(v) }))} />
        </Card>
        <Card className="p-5">
          <h2 className="mb-4 text-[13px] font-medium">Spend by property</h2>
          <BarRowList items={byProperty.map(({ p, v }) => ({ id: p.code, label: p.name, value: v, rightText: money(v) }))} />
        </Card>
      </div>
    </PageBody>
  );
}


"use client";

import { useRootScale } from "@/hooks/use-root-scale";

import {
  CardSpendSelects,
  NoMatchingSpend,
  UsaliChips,
  useCardSpendFilters,
} from "./spend-filters";
import { FilterChip } from "@/components/primitives/filter-chip";

import { useMemo, useState } from "react";
import {
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip as RTooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardTitle } from "@/components/primitives/card";
import { SegmentedControl } from "@/components/primitives/segmented";
import {
  CapsuleColumns,
  Legend,
  SegmentBar,
  INK,
  ORANGE,
} from "@/components/charts/grammar";
import { DEPT_COLOR, deptShares } from "@/lib/card-art";
import { DEPARTMENT_LABEL } from "@/lib/config/usali";
import { Select } from "@/components/primitives/input";
import { DeltaLine } from "@/components/primitives/delta";
import { PageBody, PageHeader } from "@/components/shared/page-header";
import { StatRow, StatTile } from "@/components/shared/stat-tile";
import { DateRangePill } from "@/components/shared/date-range-pill";
import {
  PropertyScopePill,
  usePropertyScope,
} from "@/components/shared/property-scope-pill";
import { BarRowList } from "@/components/bar-row-list";
import { ChartTooltipBox } from "@/components/charts/chart-bits";
import { useChartColors } from "@/components/charts/use-chart-colors";
import { useQueryState } from "@/hooks/use-query-state";
import { addDays, diffDays, startOfWeek, type ISODate } from "@/lib/dates";
import { TODAY } from "@/lib/seed/now";
import { mulberry32 } from "@/lib/seed/rng";
import {
  DATE_RANGE_KEYS,
  dateRangeFor,
  type DateRangeKey,
} from "@/lib/date-range";
import {
  formatCurrency,
  formatDate,
  formatSignedPercent,
  money,
} from "@/lib/format";
import {
  CARD_CATEGORIES,
  CASH_BACK_ARCHIVE_2026,
  departmentSpend,
  matchesCardKind,
} from "@/lib/data/card";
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
  const scale = useRootScale();
  const spendFilters = useCardSpendFilters();
  const { apply: applySpend } = spendFilters;
  const colors = useChartColors();
  const txns = useCardTxns();
  const cards = useCards();
  const { scope } = usePropertyScope();
  const [rangeKey, setRange] = useQueryState<DateRangeKey>(
    "range",
    "mtd",
    DATE_RANGE_KEYS,
  );
  const [interval, setInterval] = useQueryState<Interval>("interval", "daily", [
    "daily",
    "weekly",
    "monthly",
  ]);
  const [chartType, setChartType] = useQueryState<"line" | "bar">(
    "chart",
    "line",
    ["line", "bar"],
  );
  const [compare, setCompare] = useQueryState<Compare>("compare", "previous", [
    "previous",
    "last-year",
  ]);
  const [cardKind, setCardKind] = useQueryState<"" | "physical" | "virtual">(
    "cardType",
    "",
    ["", "physical", "virtual"],
  );
  const [merchantPeriod, setMerchantPeriod] = useState<"range" | "90d">(
    "range",
  );
  const range = dateRangeFor(rangeKey, TODAY);
  const len = diffDays(range.start, range.end) + 1;
  const prevStart = addDays(range.start, -len);
  const prevEnd = addDays(range.start, -1);

  const cardById = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  const live = useMemo(
    () =>
      applySpend(
        txns.filter(
          (t) =>
            t.status !== "declined" &&
            (!scope || t.propertyCode === scope) &&
            matchesCardKind(cardKind, cardById.get(t.cardId)),
        ),
      ),
    [txns, scope, cardKind, cardById, applySpend],
  );
  const inRange = (t: CardTransaction, s: ISODate, e: ISODate) =>
    t.date >= s && t.date <= e;
  const cur = live.filter((t) => inRange(t, range.start, range.end));
  const prev = live.filter((t) => inRange(t, prevStart, prevEnd));
  const categories = CARD_CATEGORIES.filter((c) =>
    cur.some((t) => t.category === c),
  );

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
      const inBucket = (d: ISODate) =>
        bucketOf(d, interval) === b && (!nextB || d < nextB);
      for (const c of categories)
        running[c] =
          (running[c] ?? 0) +
          sum(
            cur
              .filter((t) => t.category === c && inBucket(t.date))
              .map((t) => t.amount),
          );
      const offset = diffDays(range.start, b);
      const endOffset = nextB ? diffDays(range.start, nextB) - 1 : len - 1;
      let comp = 0;
      for (let o = Math.max(0, offset); o <= endOffset; o++) {
        const d = addDays(range.start, o);
        if (compare === "previous")
          comp += sum(
            prev
              .filter((t) => t.date === addDays(prevStart, o))
              .map((t) => t.amount),
          );
        else
          comp += lastYearDaily(
            d,
            sum(cur.filter((t) => t.date === d).map((t) => t.amount)),
          );
      }
      compRunning += comp;
      const spent = sum(
        cur.filter((t) => inBucket(t.date)).map((t) => t.amount),
      );
      const cumulative = categories.reduce((acc, c) => acc + running[c], 0);
      return {
        bucket: b,
        end: nextB ? addDays(nextB, -1) : range.end,
        ...Object.fromEntries(
          categories.map((c) => [c, Math.round(running[c] * 100) / 100]),
        ),
        total: Math.round(cumulative * 100) / 100,
        spent: Math.round(spent * 100) / 100,
        compSpent: Math.round(comp * 100) / 100,
        comparison: Math.round(compRunning * 100) / 100,
      };
    });
  }, [
    cur,
    prev,
    categories,
    interval,
    range.start,
    range.end,
    len,
    compare,
    prevStart,
  ]);

  const spend = sum(cur.map((t) => t.amount));
  const prevSpend =
    compare === "previous"
      ? sum(prev.map((t) => t.amount))
      : (series[series.length - 1]?.comparison ?? 0);
  const cashBack = sum(cur.map((t) => t.cashBack));
  const statements = useStatements();
  const cashBackYtd =
    CASH_BACK_ARCHIVE_2026 +
    sum(
      statements
        .filter((st) => st.periodStart.startsWith(TODAY.slice(0, 4)))
        .map((st) => st.cashBack),
    );
  const delta = prevSpend ? ((spend - prevSpend) / prevSpend) * 100 : 0;
  const policy = useCardPolicyResults();
  const outsideMonth = live.filter(
    (t) =>
      t.date.startsWith(TODAY.slice(0, 7)) &&
      policy.get(t.id)?.status === "outside",
  );
  const kindCards = cards.filter(
    (c) =>
      matchesCardKind(cardKind, c) &&
      (!scope || c.propertyCode === scope) &&
      (!spendFilters.filters.holder ||
        c.cardholderId === spendFilters.filters.holder) &&
      (!spendFilters.filters.team ||
        spendFilters.membership[c.cardholderId] === spendFilters.filters.team),
  );
  const activeCards = kindCards.filter((c) => c.status === "active").length;

  const merchantTxns =
    merchantPeriod === "range"
      ? cur
      : live.filter((t) => inRange(t, addDays(TODAY, -89), TODAY));
  const merchants = [
    ...merchantTxns
      .reduce(
        (m, t) => m.set(t.merchant, (m.get(t.merchant) ?? 0) + t.amount),
        new Map<string, number>(),
      )
      .entries(),
  ]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);
  const byProperty = PROPERTIES.map((p) => ({
    p,
    v: sum(cur.filter((t) => t.propertyCode === p.code).map((t) => t.amount)),
  }))
    .filter((x) => x.v > 0)
    .sort((a, b) => b.v - a.v);
  const compLabel =
    compare === "previous" ? "Previous period" : "Same period last year";
  // Card spend by department, in the same department colors as the card face.
  const deptSegments = deptShares(departmentSpend(cur)).map((d) => ({
    key: d.dept,
    label: DEPARTMENT_LABEL[d.dept],
    value: d.amount,
    amount: money(d.amount),
    color: DEPT_COLOR[d.dept],
  }));
  const bucketLabel = (b: string) =>
    interval === "monthly" ? formatDate(b).split(" ")[0] : formatDate(b);
  const summary =
    `Cumulative card spend by category, ${range.label.toLowerCase()}: ${formatCurrency(spend)} against ${formatCurrency(prevSpend)} for the ${compLabel.toLowerCase()}. ` +
    categories
      .map(
        (c) =>
          `${c} ${formatCurrency(sum(cur.filter((t) => t.category === c).map((t) => t.amount)))}`,
      )
      .join(", ");

  return (
    <PageBody>
      <PageHeader
        title="Analytics"
        subtitle="Where card spend goes and what it earns back."
        right={<PropertyScopePill />}
      />
      <div className="flex flex-wrap items-center gap-3">
        <DateRangePill value={rangeKey} onChange={setRange} />
        <Select
          aria-label="Interval"
          value={interval}
          onChange={(e) => setInterval(e.target.value as Interval)}
        >
          <option value="daily">Daily</option>
          <option value="weekly">Weekly</option>
          <option value="monthly">Monthly</option>
        </Select>
        <SegmentedControl
          size="sm"
          ariaLabel="Chart type"
          active={chartType}
          onChange={(k) => setChartType(k as "line" | "bar")}
          segments={[
            { key: "line", label: "Line" },
            { key: "bar", label: "Bar" },
          ]}
        />
        <Select
          aria-label="Card type"
          value={cardKind}
          onChange={(e) =>
            setCardKind(e.target.value as "" | "physical" | "virtual")
          }
        >
          <option value="">All card types</option>
          <option value="physical">Physical</option>
          <option value="virtual">Virtual</option>
        </Select>
        <Select
          aria-label="Compare to"
          value={compare}
          onChange={(e) => setCompare(e.target.value as Compare)}
        >
          <option value="previous">Compare to previous period</option>
          <option value="last-year">Compare to same period last year</option>
        </Select>
        <CardSpendSelects f={spendFilters} />
        {spendFilters.chips.map((c) => (
          <FilterChip key={c.k} label={c.label} onRemove={c.clear} />
        ))}
      </div>
      <UsaliChips
        filters={spendFilters.filters}
        onChange={(dept) => spendFilters.update({ dept })}
      />
      {spendFilters.active && live.length === 0 ? (
        <NoMatchingSpend onClear={spendFilters.clear} />
      ) : (
        <>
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
            <StatTile
              label="Cash back received"
              value={formatCurrency(cashBack, { cents: true })}
              caption={`Year to date ${formatCurrency(cashBackYtd, { cents: true })}`}
            />
            <StatTile
              label="Active cards"
              value={String(activeCards)}
              caption={`${kindCards.filter((c) => c.status === "frozen").length} frozen`}
            />
            <StatTile
              label="Outside policy"
              value={String(outsideMonth.length)}
              caption={`${money(sum(outsideMonth.map((t) => t.amount)))} this month`}
            />
          </StatRow>
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
            <Card className="xl:col-span-8">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <CardTitle>
                    {chartType === "bar"
                      ? `Spend by ${interval === "daily" ? "day" : interval === "weekly" ? "week" : "month"}`
                      : "Cumulative spend"}
                  </CardTitle>
                  <p className="mt-1 text-[0.8125rem] text-text-tertiary">
                    {money(spend)} · {compLabel} {money(prevSpend)}
                  </p>
                </div>
                <Legend
                  items={
                    chartType === "bar"
                      ? [
                          { label: "Spent", color: INK },
                          { label: "Today", color: ORANGE },
                        ]
                      : [
                          { label: range.label, color: INK },
                          { label: compLabel, color: colors.textTertiary },
                        ]
                  }
                />
              </div>
              {chartType === "bar" ? (
                <CapsuleColumns
                  className="mt-6"
                  height={200}
                  ariaLabel={summary}
                  data={series.map((r) => {
                    const current = TODAY >= r.bucket && TODAY <= r.end;
                    const compDate =
                      compare === "previous"
                        ? addDays(prevStart, diffDays(range.start, r.bucket))
                        : addDays(r.bucket, -365);
                    return {
                      key: r.bucket,
                      label: bucketLabel(r.bucket),
                      value: r.spent,
                      state: current ? ("current" as const) : ("past" as const),
                      valueLabel: formatCurrency(r.spent, {
                        compact: true,
                      }).replace(/K$/, "k"),
                      tooltip: {
                        title:
                          r.end === r.bucket
                            ? formatDate(r.bucket)
                            : `${formatDate(r.bucket)} – ${formatDate(r.end)}`,
                        tag: current ? "Today" : undefined,
                        amount: money(r.spent),
                        fact: `${compLabel} · ${formatDate(compDate)}: ${money(r.compSpent)}`,
                      },
                    };
                  })}
                />
              ) : (
                <div className="mt-6 h-[17.5rem]" role="img" aria-label={summary}>
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      data={series}
                      margin={{ top: 8 * scale, right: 8 * scale, left: 0, bottom: 0 }}
                    >
                      <XAxis
                        dataKey="bucket"
                        tickLine={false}
                        axisLine={false}
                        tick={{ fill: colors.axisText, fontSize: Math.max(11, 11 * scale) }}
                        tickFormatter={bucketLabel}
                        minTickGap={24}
                      />
                      <YAxis
                        tickLine={false}
                        axisLine={false}
                        width={56 * scale}
                        tick={{ fill: colors.axisText, fontSize: Math.max(11, 11 * scale) }}
                        tickFormatter={(v) =>
                          formatCurrency(v, { compact: true })
                        }
                      />
                      <RTooltip
                        cursor={{ stroke: colors.borderStrong, strokeWidth: 1 }}
                        content={({ active, payload }) => {
                          if (!active || !payload?.length) return null;
                          const row = payload[0].payload as {
                            bucket: string;
                            total: number;
                            comparison: number;
                          };
                          const compDate =
                            compare === "previous"
                              ? addDays(
                                  prevStart,
                                  diffDays(range.start, row.bucket),
                                )
                              : addDays(row.bucket, -365);
                          return (
                            <ChartTooltipBox
                              title={formatDate(row.bucket)}
                              rows={[
                                {
                                  label: "Spent so far",
                                  value: money(row.total),
                                  color: colors.textPrimary,
                                  strong: true,
                                },
                                {
                                  label: `${compLabel} · ${formatDate(compDate)}`,
                                  value: money(row.comparison),
                                  color: colors.textTertiary,
                                },
                              ]}
                            />
                          );
                        }}
                      />
                      <Line
                        type="monotone"
                        dataKey="comparison"
                        stroke={colors.textTertiary}
                        strokeDasharray="3 4"
                        dot={false}
                        strokeWidth={1.5}
                        isAnimationActive={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="total"
                        stroke={colors.textPrimary}
                        dot={false}
                        strokeWidth={2}
                        activeDot={{
                          r: 4,
                          fill: colors.textPrimary,
                          stroke: "#fff",
                          strokeWidth: 2,
                        }}
                        isAnimationActive={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>
            <Card className="xl:col-span-4">
              <CardTitle>Spend by department</CardTitle>
              <p className="mt-1 text-[0.8125rem] text-text-tertiary">
                {range.label} · {deptSegments.length} departments ·{" "}
                {categories.length} categories
              </p>
              <SegmentBar
                className="mt-5"
                compact
                ariaLabel={`Card spend by department, ${range.label.toLowerCase()}`}
                segments={deptSegments}
              />
            </Card>
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card>
              <div className="mb-5 flex items-center justify-between gap-3">
                <CardTitle>Top 5 merchants</CardTitle>
                <Select
                  aria-label="Merchant period"
                  className="h-8"
                  value={merchantPeriod}
                  onChange={(e) =>
                    setMerchantPeriod(e.target.value as "range" | "90d")
                  }
                >
                  <option value="range">{range.label}</option>
                  <option value="90d">Last 90 days</option>
                </Select>
              </div>
              <BarRowList
                items={merchants.map(([m, v]) => ({
                  id: m,
                  label: m,
                  value: v,
                  rightText: money(v),
                }))}
              />
            </Card>
            <Card>
              <CardTitle className="mb-5">Spend by property</CardTitle>
              <BarRowList
                items={byProperty.map(({ p, v }) => ({
                  id: p.code,
                  label: p.name,
                  value: v,
                  rightText: money(v),
                }))}
              />
            </Card>
          </div>
        </>
      )}
    </PageBody>
  );
}

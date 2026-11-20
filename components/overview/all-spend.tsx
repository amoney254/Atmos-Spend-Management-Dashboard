"use client";

import { useMemo } from "react";
import Link from "next/link";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { Card, CardLabel, CardTitle } from "@/components/primitives/card";
import { Figure } from "@/components/primitives/figure";
import { DeltaPill } from "@/components/primitives/delta";
import { SegmentedControl } from "@/components/primitives/segmented";
import { CapsuleColumns, INK, Legend, ORANGE, SegmentBar } from "@/components/charts/grammar";
import { usePropertyScope } from "@/components/shared/property-scope-pill";
import { useQueryState } from "@/hooks/use-query-state";

import { CARD_CATEGORIES } from "@/lib/data/card";
import { USALI_CHIP_LABEL } from "@/lib/data/card-filters";
import { DEPARTMENT_LABEL } from "@/lib/config/usali";
import { PROPERTIES, propertyName } from "@/lib/data/properties";
import { SEASON_COLOR, SEASON_LABEL, allSpendInsights, allSpendRecords, dailySeries, inScope, monthlySeries, sameDaysLastMonth, sameMonthLastYear, seasonsFor, splitTotals, weeklySeries, type SpendBucket } from "@/lib/data/all-spend";
import { addDays, type ISODate } from "@/lib/dates";
import { formatCurrency, formatDate, formatSignedPercent, money } from "@/lib/format";
import { TODAY } from "@/lib/seed/now";
import { SPEND_HISTORY } from "@/lib/seed/spend-history";
import { useBills, useVendors } from "@/lib/stores/billpay-store";
import { useCardTxns } from "@/lib/stores/card-store";

const compact = (v: number) => formatCurrency(v, { compact: true }).replace(/K$/, "k");
const EARLIEST: ISODate = addDays(TODAY, -130);

/** Card and invoice spend records from about four months back, in the current scope. */
export function useAllSpend() {
  const bills = useBills();
  const vendors = useVendors();
  const txns = useCardTxns();
  const { scope } = usePropertyScope();
  const all = useMemo(() => {
    const vendorName = (id: string | null) => vendors.find((v) => v.id === id)?.name ?? "Vendor";
    return allSpendRecords({ bills, txns, vendorName }, EARLIEST, TODAY);
  }, [bills, txns, vendors]);
  return { all, scoped: useMemo(() => inScope(all, scope), [all, scope]), scope };
}

const MONTH_START = `${TODAY.slice(0, 7)}-01`;

export function useAllSpendThisMonth() {
  const { scoped } = useAllSpend();
  return useMemo(() => {
    const prev = sameDaysLastMonth(MONTH_START, TODAY);
    const current = scoped.filter((r) => r.date >= MONTH_START && r.date <= TODAY);
    const previous = scoped.filter((r) => r.date >= prev.start && r.date <= prev.end);
    const now = splitTotals(current);
    const before = splitTotals(previous);
    const deltaPct = before.total ? ((now.total - before.total) / before.total) * 100 : 0;
    return { ...now, before: before.total, deltaPct, prev, current, previous };
  }, [scoped]);
}

export function AllSpendThisMonth({ className }: { className?: string }) {
  const s = useAllSpendThisMonth();
  return (
    <Card className={cn("flex flex-col", className)} data-testid="all-spend-tile">
      <CardLabel>All spend this month</CardLabel>
      <p className="mt-0.5 text-[0.75rem] text-text-tertiary">card and invoices</p>
      <Figure value={formatCurrency(s.total)} size="tile" className="mt-3" />
      <div className="mt-3 flex flex-wrap items-center gap-2 text-[0.75rem] text-text-tertiary">
        <DeltaPill value={s.deltaPct}>{formatSignedPercent(s.deltaPct)}</DeltaPill>
        vs {formatDate(s.prev.start)} – {formatDate(s.prev.end)}
      </div>
      <SegmentBar
        className="mt-auto pt-6"
        compact
        ariaLabel={`Invoices ${money(s.invoices)} and card ${money(s.card)} this month`}
        segments={[
          { key: "invoices", label: "Invoices", value: s.invoices, amount: money(s.invoices), color: INK },
          { key: "card", label: "Card", value: s.card, amount: money(s.card), color: ORANGE },
        ]}
      />
    </Card>
  );
}

function Insight({ label, title, detail, href, className }: { label: string; title: React.ReactNode; detail: React.ReactNode; href: string; className?: string }) {
  return (
    <Link href={href} className={cn("info-surface card-lift flex min-h-[7.75rem] flex-col rounded-[1.375rem] bg-surface-1 p-5 shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30", className)} data-card="">
      <span className="text-[0.75rem] text-text-tertiary">{label}</span>
      <span className="mt-2 line-clamp-2 text-[0.9375rem] font-semibold tracking-[-0.01em] text-text-primary">{title}</span>
      <span className="mt-auto pt-2 text-[0.75rem] tabular-nums text-text-secondary">{detail}</span>
    </Link>
  );
}

/** Six facts about this month's card and invoice spend, each opening the view behind it. */
export function AllSpendInsights({ className }: { className?: string }) {
  const s = useAllSpendThisMonth();
  const { current, previous } = s;
  const i = useMemo(() => allSpendInsights(current, previous), [current, previous]);
  const mover = i.movers[0];
  return (
    <ul className={cn("grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3", className)} aria-label="Spend insights">
      {i.dept && (
        <li>
          <Insight label="Top USALI department" title={DEPARTMENT_LABEL[i.dept.key]} detail={`${money(i.dept.amount)} · ${Math.round((i.dept.amount / (s.total || 1)) * 100)}% of spend`} href={`/card/analytics?dept=${i.dept.key}`} />
        </li>
      )}
      {i.category && (
        <li>
          <Insight label="Top category" title={i.category.key} detail={money(i.category.amount)} href={CARD_CATEGORIES.includes(i.category.key) ? `/card/transactions?tab=all&category=${encodeURIComponent(i.category.key)}` : "/billpay/payments-out"} />
        </li>
      )}
      {i.vendor && (
        <li>
          <Insight label="Top vendor" title={i.vendor.name} detail={`card ${money(i.vendor.card)} · invoices ${money(i.vendor.invoices)}`} href={`/billpay/vendors?q=${encodeURIComponent(i.vendor.name)}`} />
        </li>
      )}
      {i.property && (
        <li>
          <Insight label="Top property" title={propertyName(i.property.key)} detail={money(i.property.amount)} href={`/properties/${i.property.key}`} />
        </li>
      )}
      {i.largest && (
        <li>
          <Insight
            label={i.largest.source === "card" ? "Largest single charge" : "Largest single invoice"}
            title={i.largest.vendor}
            detail={`${money(i.largest.amount)} · ${formatDate(i.largest.date)}`}
            href={i.largest.source === "card" ? `/card/transactions?tab=all&txn=${i.largest.id}` : `/billpay/bills/${i.largest.id}`}
          />
        </li>
      )}
      {mover && (
        <li>
          <Insight
            label="Biggest mover vs last month"
            title={
              <span className="inline-flex items-center gap-1.5">
                {mover.change >= 0 ? <ArrowUpRight size="0.9375rem" aria-hidden /> : <ArrowDownRight size="0.9375rem" aria-hidden />}
                {USALI_CHIP_LABEL[mover.department]} {mover.change >= 0 ? "up" : "down"} {money(Math.abs(mover.change))}
              </span>
            }
            detail={`${money(mover.now)} vs ${money(mover.before)} the same days of ${new Date(`${s.prev.start}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", timeZone: "UTC" })}`}
            href={`/card/analytics?dept=${mover.department}`}
          />
        </li>
      )}
    </ul>
  );
}

const VIEWS = ["day", "week", "month"] as const;
type View = (typeof VIEWS)[number];
const VIEW_LABEL: Record<View, string> = { day: "Day", week: "Week", month: "Month" };

/** Card and invoice spend by day (30), week (13) or month (Oct 2025 – now), with season bands by month. */
export function SpendOverTime({ className }: { className?: string }) {
  const { scoped, scope } = useAllSpend();
  const [view, setView] = useQueryState<View>("spend", "day", VIEWS);
  const props = useMemo(() => (scope ? PROPERTIES.filter((p) => p.code === scope) : PROPERTIES), [scope]);
  const seasons = useMemo(() => seasonsFor(props), [props]);
  const buckets: SpendBucket[] = useMemo(() => {
    if (view === "day") return dailySeries(scoped, TODAY);
    if (view === "week") return weeklySeries(scoped, TODAY);
    return monthlySeries(SPEND_HISTORY, scoped, scope, TODAY);
  }, [view, scoped, scope]);
  const total = buckets.reduce((s, b) => s + b.total, 0);
  const current = buckets.find((b) => b.current);

  const data = buckets.map((b) => {
    const season = view === "month" ? (seasons[b.key] ?? (seasons[sameMonthLastYear(b.key)] ? { ...seasons[sameMonthLastYear(b.key)], fromLastYear: true } : undefined)) : undefined;
    const fromLastYear = !!season && !seasons[b.key];
    const title = view === "day" ? formatDate(b.start) : view === "week" ? `${formatDate(b.start)} – ${formatDate(b.end)}` : `${new Date(`${b.key}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" })}`;
    const facts = [`Invoices ${money(b.invoices)} · Card ${money(b.card)}`];
    if (season) facts.push(fromLastYear ? `${SEASON_LABEL[season.season]} season, as in ${new Date(`${sameMonthLastYear(b.key)}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" })}` : `${SEASON_LABEL[season.season]} season · ${season.occupancy.toFixed(1)}% occupancy, from Sage Intacct`);
    if (fromLastYear) facts.push("Occupancy not closed yet");
    return {
      key: b.key,
      label: b.label,
      value: b.total,
      state: b.current ? ("current" as const) : ("past" as const),
      valueLabel: compact(b.total),
      band: season ? { color: SEASON_COLOR[season.season], label: season.season } : undefined,
      tooltip: { title, tag: b.current ? (view === "month" ? "Month to date" : view === "week" ? "This week" : "Today") : undefined, amount: money(b.total), facts },
    };
  });

  return (
    <Card className={cn("flex flex-col", className)} data-testid="spend-over-time">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <CardTitle>Spend over time</CardTitle>
          <p className="mt-1 text-[0.8125rem] text-text-tertiary">
            card and invoices · {compact(total)} {view === "day" ? "in the last 30 days" : view === "week" ? "in the last 13 weeks" : "Oct 2025 to date"}
            {current ? ` · ${view === "month" ? "October to date" : view === "week" ? "this week" : "today"} ${compact(current.total)}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {view === "month" && (
            <Legend
              items={[
                { label: "Peak", color: SEASON_COLOR.peak },
                { label: "Shoulder", color: SEASON_COLOR.shoulder },
                { label: "Low", color: SEASON_COLOR.low },
              ]}
            />
          )}
          <SegmentedControl size="sm" role="tablist" ariaLabel="Spend over time by" active={view} onChange={(k) => setView(k as View)} segments={VIEWS.map((v) => ({ key: v, label: VIEW_LABEL[v] }))} />
        </div>
      </div>
      <CapsuleColumns
        className="mt-6"
        height={168}
        todayLabel={view === "month" ? "Oct" : view === "week" ? "This week" : "Today"}
        ariaLabel={`Card and invoice spend by ${view}${scope ? ` at ${propertyName(scope)}` : ""}`}
        data={data}
      />
      {view === "month" && <p className="mt-4 text-[0.75rem] text-text-tertiary">Seasons by occupancy terciles across the 12 closed months{scope ? "" : ", weighted by rooms"}. Occupancy from Sage Intacct statistical accounts.</p>}
    </Card>
  );
}

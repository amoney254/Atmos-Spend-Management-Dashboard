"use client";

import { useMemo } from "react";
import Link from "next/link";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { Card, CardLabel } from "@/components/primitives/card";
import { Figure } from "@/components/primitives/figure";
import { DeltaPill } from "@/components/primitives/delta";
import { INK, ORANGE, SegmentBar } from "@/components/charts/grammar";
import { usePropertyScope } from "@/components/shared/property-scope-pill";

import { CARD_CATEGORIES } from "@/lib/data/card";
import { USALI_CHIP_LABEL } from "@/lib/data/card-filters";
import { DEPARTMENT_LABEL } from "@/lib/config/usali";
import { propertyName } from "@/lib/data/properties";
import { allSpendInsights, allSpendRecords, inScope, sameDaysLastMonth, splitTotals } from "@/lib/data/all-spend";
import { addDays, type ISODate } from "@/lib/dates";
import { formatCurrency, formatDate, formatSignedPercent, money } from "@/lib/format";
import { TODAY } from "@/lib/seed/now";
import { useBills, useVendors } from "@/lib/stores/billpay-store";
import { useCardTxns } from "@/lib/stores/card-store";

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
      <p className="mt-0.5 text-[max(11px,0.75rem)] text-text-tertiary">card and invoices</p>
      <Figure value={formatCurrency(s.total)} size="tile" className="mt-3" />
      <div className="mt-3 flex flex-wrap items-center gap-2 text-[max(11px,0.75rem)] text-text-tertiary">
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
    <Link href={href} className={cn("info-surface card-lift flex min-h-[7.75rem] flex-col rounded-[var(--radius-card)] bg-surface-1 p-5 shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30", className)} data-card="">
      <span className="text-[max(11px,0.75rem)] text-text-tertiary">{label}</span>
      <span className="mt-2 line-clamp-2 text-[0.9375rem] font-semibold tracking-[-0.01em] text-text-primary">{title}</span>
      <span className="mt-auto pt-2 text-[max(11px,0.75rem)] tabular-nums text-text-secondary">{detail}</span>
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
          <Insight label="Top vendor" title={i.vendor.name} detail={`card ${money(i.vendor.card)} · invoices ${money(i.vendor.invoices)}`} href={`/overview?spend-page=2&vendor=${encodeURIComponent(i.vendor.key)}`} />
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

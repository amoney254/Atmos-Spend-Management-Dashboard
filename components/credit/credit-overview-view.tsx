"use client";

import { NumberTile, hasPhoto } from "@/components/primitives/number-tile";

import { UsageBar } from "@/components/primitives/usage-bar";
import { useMemo } from "react";
import Link from "next/link";
import { Card, CardLabel, CardTitle } from "@/components/primitives/card";
import { Figure } from "@/components/primitives/figure";
import { PageBody, PageHeader, SectionHeader } from "@/components/shared/page-header";
import { CapsuleColumns, DotGrid, LAVENDER, Legend, ORANGE } from "@/components/charts/grammar";
import { urgencyColor } from "@/lib/chart-colors";
import { niceDotUnit } from "@/lib/data/overview";
import { addDays, diffDays, startOfWeek } from "@/lib/dates";
import { TODAY } from "@/lib/seed/now";
import { CARD_LIMIT, FLEXPAY_LIMIT, FLEXPAY_RATES } from "@/lib/config/credit";
import { formatCurrency, formatDate, formatPercent, money } from "@/lib/format";
import { sum } from "@/lib/data/bills";
import { useCardBalance, useFlexPaySummary, useRepayments } from "@/lib/stores/derived";
import { RepaymentsTable } from "@/components/payments/repayments-table";

/** One product's line under the Available credit hero: limit, used and available, with its Details link. */
function ProductRow({ title, limit, used, available, usedLabel, extra, href }: { title: string; limit: number; used: number; available: number; usedLabel: string; extra?: string; href: string }) {
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-border py-3.5 first:border-t-0">
      <span className="min-w-[11.25rem] flex-1">
        <span className="block text-[0.8125rem] font-normal text-text-primary">{title}</span>
        {extra && <span className="block text-[max(11px,0.75rem)] text-text-tertiary">{extra}</span>}
        <UsageBar size="sm" className="mt-2 max-w-[15rem]" used={used} limit={limit} ariaLabel={`${title} limit`} />
      </span>
      <dl className="grid grid-cols-3 gap-6 text-[0.8125rem] tabular-nums">
        <div>
          <dt className="text-[max(11px,0.75rem)] text-text-tertiary">Limit</dt>
          <dd className="text-text-primary">{formatCurrency(limit, { compact: true })}</dd>
        </div>
        <div>
          <dt className="text-[max(11px,0.75rem)] text-text-tertiary">{usedLabel}</dt>
          <dd className="text-text-primary">{formatCurrency(used, { compact: true })}</dd>
        </div>
        <div>
          <dt className="text-[max(11px,0.75rem)] text-text-tertiary">Available</dt>
          <dd className="text-text-primary">{formatCurrency(available, { compact: true })}</dd>
        </div>
      </dl>
      <Link href={href} className="press rounded-full bg-surface-2 px-3 py-1 text-[max(11px,0.75rem)] font-normal text-text-primary hover:bg-[#ebe9e5]">
        Details
      </Link>
    </div>
  );
}

// FlexPay repayments by when they fall due, colored on the urgency scale.
const FLEX_BUCKETS = [
  { key: "31plus", label: "31+ days past due", color: urgencyColor("longOverdue") },
  { key: "overdue", label: "1–30 days past due", color: urgencyColor("overdue") },
  { key: "week", label: "This week", color: urgencyColor("dueThisWeek") },
  { key: "30", label: "Next 30 days", color: urgencyColor("notDue") },
  { key: "60", label: "31–60 days", color: urgencyColor("notDue") },
  { key: "later", label: "Later", color: urgencyColor("notDue") },
] as const;

export function CreditOverviewView() {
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
  const totalLimit = CARD_LIMIT + FLEXPAY_LIMIT;
  const totalAvailable = card.available + available;
  const flexDue = useMemo(() => {
    const rows = repayments.filter((r) => r.kind === "flexpay");
    const bucketOf = (r: (typeof rows)[number]) => {
      const d = diffDays(TODAY, r.dueDate);
      if (r.status === "overdue" || d < 0) return d < -30 ? "31plus" : "overdue";
      if (r.dueDate <= addDays(startOfWeek(TODAY), 6)) return "week";
      return d <= 30 ? "30" : d <= 60 ? "60" : "later";
    };
    const groups = FLEX_BUCKETS.map((b) => {
      const list = rows.filter((r) => bucketOf(r) === b.key);
      return { ...b, count: list.length, total: sum(list.map((r) => r.amount)) };
    }).filter((g) => g.count > 0 || !["31plus", "overdue"].includes(g.key));
    const unit = niceDotUnit(sum(groups.map((g) => g.total)), 70);
    return { groups, unit, total: sum(groups.map((g) => g.total)), count: rows.length };
  }, [repayments]);
  return (
    <PageBody>
      <PageHeader title="Credit" subtitle="Your ΛTMOS Corporate Card and FlexPay limits, and what's due back." />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="flex flex-col gap-4 lg:col-span-7">
        {hasPhoto("avocado-glow") ? (
          // Ink text on avocado-glow; the bar's track is ink at 12%.
          <NumberTile photo="avocado-glow" label="Available credit" value={money(totalAvailable)} caption={`of ${formatCurrency(totalLimit, { compact: true })} across the card and FlexPay · ${formatPercent(((totalLimit - totalAvailable) / totalLimit) * 100)} used`}>
            <UsageBar className="mt-5 [&_[role=meter]]:bg-[rgb(28_28_30/0.12)] [&>span:first-child]:bg-[rgb(28_28_30/0.12)]" used={totalLimit - totalAvailable} limit={totalLimit} ariaLabel="Credit used across the card and FlexPay" />
          </NumberTile>
        ) : null}
        <Card>
          {!hasPhoto("avocado-glow") && (
            <>
              <div className="flex items-start justify-between gap-3">
                <CardLabel>Available credit</CardLabel>
              </div>
              <Figure value={money(totalAvailable)} size="tile" className="mt-3" />
              <p className="mt-2 text-[0.8125rem] text-text-tertiary">
                of {formatCurrency(totalLimit, { compact: true })} across the card and FlexPay · {formatPercent(((totalLimit - totalAvailable) / totalLimit) * 100)} used
              </p>
              <UsageBar className="mt-5" used={totalLimit - totalAvailable} limit={totalLimit} ariaLabel="Credit used across the card and FlexPay" />
            </>
          )}
          <div className={hasPhoto("avocado-glow") ? "" : "mt-4"}>
            <ProductRow title="ΛTMOS Corporate Card" limit={CARD_LIMIT} used={card.balance} available={card.available} usedLabel="Balance" href="/card/transactions" />
            <ProductRow title="FlexPay" limit={FLEXPAY_LIMIT} used={outstanding} available={available} usedLabel="Outstanding" extra={`30 days ${formatPercent(FLEXPAY_RATES[30] * 100, 2)} · 60 days ${formatPercent(FLEXPAY_RATES[60] * 100, 2)}`} href="/credit/flexpay" />
          </div>
        </Card>
        </div>
        <Card className="lg:col-span-5">
          <CardTitle>FlexPay due</CardTitle>
          <p className="mt-1 text-[0.8125rem] text-text-tertiary">
            {flexDue.count} repayments · {money(flexDue.total)}
          </p>
          <DotGrid
            className="mt-6"
            rows={6}
            ariaLabel={`FlexPay repayments by due date: ${flexDue.groups.map((g) => `${g.label} ${money(g.total)}`).join(", ")}`}
            unitNote={`Each dot is about ${formatCurrency(flexDue.unit, { compact: true }).replace(/K$/, "k")}`}
            groups={flexDue.groups.map((g) => ({ key: g.key, label: `${g.label} · ${g.count}`, amount: formatCurrency(g.total, { compact: true }).replace(/K$/, "k"), dots: Math.round(g.total / flexDue.unit), color: g.color }))}
          />
        </Card>
      </div>
      <Card className="p-0">
        <SectionHeader title="By property" description="Card spend this cycle and open FlexPay balance against each property's sub-limit." />
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-[0.8125rem]" aria-label="Credit by property">
            <thead>
              <tr className="border-b border-border text-left text-[max(11px,0.75rem)] font-normal text-text-tertiary">
                <th scope="col" className="px-6 py-3 font-normal">Property</th>
                <th scope="col" className="px-6 py-3 font-normal">Card used / sub-limit</th>
                <th scope="col" className="px-6 py-3 font-normal">FlexPay balance / sub-limit</th>
              </tr>
            </thead>
            <tbody>
              {card.byProperty.map((c) => {
                const f = c.owner === "GROUP" ? null : byProperty[c.owner];
                return (
                  <tr key={c.owner} className="border-b border-border last:border-b-0">
                    <th scope="row" className="px-6 py-3.5 text-left text-[0.8125rem] font-normal text-text-primary">
                      {c.name}
                    </th>
                    <td className="min-w-[15rem] px-6 py-3.5">
                      <UsageBar size="sm" used={c.used} limit={c.limit} showLabel ariaLabel={`${c.name} card sub-limit`} />
                    </td>
                    <td className="min-w-[15rem] px-6 py-3.5">{f ? <UsageBar size="sm" used={f.used} limit={f.limit} showLabel ariaLabel={`${c.name} FlexPay sub-limit`} /> : <span className="text-[max(11px,0.75rem)] text-text-tertiary">Allocated bills count toward each property&apos;s share</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>Repayments, next 90 days</CardTitle>
            <p className="mt-1 text-[0.8125rem] text-text-tertiary">Card statements and FlexPay repayments, by week</p>
          </div>
          <Legend items={[{ label: "This week", color: ORANGE }, { label: "Scheduled", color: LAVENDER }]} />
        </div>
        <CapsuleColumns
          className="mt-6"
          height={170}
          ariaLabel={`Weekly repayments for 13 weeks: ${weeks.filter((w) => w.card + w.flexpay > 0).map((w) => `week of ${formatDate(w.week)} ${formatCurrency(w.card + w.flexpay)}`).join(", ")}`}
          todayLabel="This week"
          data={weeks.map((w, i) => ({
            key: w.week,
            label: formatDate(w.week),
            value: w.card + w.flexpay,
            state: i === 0 ? ("current" as const) : ("future" as const),
            valueLabel: w.card + w.flexpay > 0 ? formatCurrency(w.card + w.flexpay, { compact: true }).replace(/K$/, "k") : undefined,
            tooltip: { title: `Week of ${formatDate(w.week)}`, amount: money(w.card + w.flexpay), fact: `Card ${money(w.card)} · FlexPay ${money(w.flexpay)}` },
          }))}
        />
      </Card>
      <Card className="p-0">
        <SectionHeader title="Next 5 FlexPay repayments" right={<Link href="/credit/flexpay" className="text-[0.8125rem] font-normal text-text-primary hover:underline">View all</Link>} />
        <div className="mt-4">
          <RepaymentsTable rows={repayments.filter((r) => r.kind === "flexpay").slice(0, 5)} />
        </div>
      </Card>
    </PageBody>
  );
}

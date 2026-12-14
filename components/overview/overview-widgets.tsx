"use client";

import { useMemo, useRef } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { Card, CardTitle } from "@/components/primitives/card";
import { UsageBar } from "@/components/primitives/usage-bar";
import { CapsuleColumns } from "@/components/charts/grammar";
import { usePropertyScope } from "@/components/shared/property-scope-pill";
import { useElementRem } from "@/hooks/use-element-rem";
import { useCardBalance } from "@/lib/stores/derived";
import { useAutopay } from "@/lib/stores/payments-store";
import { rankVendors, splitTotals, weeklySeries, weekStart } from "@/lib/data/all-spend";
import { addDays, diffDays } from "@/lib/dates";
import { TODAY } from "@/lib/seed/now";
import { formatCurrency, formatDate, formatWeekday, money } from "@/lib/format";
import { BillingCycle } from "./obsidian-card";
import { useAllSpend, useAllSpendThisMonth } from "./all-spend";
import { Figure } from "@/components/primitives/figure";
import { formatSignedPercent } from "@/lib/format";

/** Short money, as the rest of the Overview draws it ("$4.2k"). */
const compact = (v: number) => formatCurrency(v, { compact: true }).replace(/K$/, "k");

// ---------- Catalog ----------

export type WidgetId =
  | "card-balance"
  | "attention"
  | "coming-up"
  | "since-last"
  | "shortcuts"
  | "cycle"
  | "spend-weekly"
  | "week-summary"
  | "spend-month"
  | "statement-due"
  | "cash-out"
  | "sub-limits"
  | "month-recap";

/**
 * A box on the Overview. Widths are columns of 12 (4 small, 8 medium, 12 wide). Heights are
 * rows: 1 is half the first row's height, 2 is the full height, 0 grows with its content.
 */
/** One way of drawing a box. The first in a box's list is its default. */
export type WidgetDisplay = { key: string; label: string; description: string };

export type WidgetMeta = { id: WidgetId; name: string; description: string; cols: 4 | 8 | 12; rows: 0 | 1 | 2; removable: boolean; displays: WidgetDisplay[] };

const d = (key: string, label: string, description: string): WidgetDisplay => ({ key, label, description });

export const WIDGETS: WidgetMeta[] = [
  { id: "card-balance", name: "Card Balance", description: "The card, its balance and what is still available.", cols: 8, rows: 2, removable: true, displays: [d("card", "Card and balance", "The card next to the balance, limit bar and buttons."), d("balance", "Balance only", "Just the numbers and buttons, no card picture.")] },
  { id: "attention", name: "Attention needed", description: "Invoices, vendors and transactions waiting on you.", cols: 4, rows: 1, removable: true, displays: [d("list", "List", "Each queue on its own row with its count."), d("count", "Total", "One big number of items waiting, then the queues in a line.")] },
  { id: "coming-up", name: "Coming up", description: "Payments, due dates and charges in the next 14 days.", cols: 4, rows: 1, removable: true, displays: [d("list", "List", "Every item, soonest first."), d("days", "By day", "The next 7 days, one row per day with its total."), d("next", "Next up", "Only the very next thing, large.")] },
  { id: "since-last", name: "Since last", description: "Activity since yesterday, last week or last month.", cols: 12, rows: 0, removable: true, displays: [d("timeline", "Timeline", "The latest events, newest first."), d("summary", "Summary", "How many of each kind of event.")] },
  { id: "shortcuts", name: "Shortcuts", description: "Quick links, and the place to add boxes.", cols: 12, rows: 0, removable: false, displays: [d("pills", "Buttons", "A row of rounded buttons."), d("list", "List", "One link per line.")] },
  { id: "cycle", name: "Billing cycle", description: "Where you are in this card cycle, when it closes and when payment is due.", cols: 8, rows: 1, removable: true, displays: [d("timeline", "Timeline", "A bar across the cycle with the key dates."), d("countdown", "Countdown", "Days left in the cycle, large.")] },
  { id: "spend-weekly", name: "Weekly spend", description: "Card and invoice spend for each of the last 8 weeks.", cols: 8, rows: 1, removable: true, displays: [d("bars", "Bar chart", "One bar per week."), d("table", "Table", "Each week as a row: card, invoices, total.")] },
  { id: "week-summary", name: "Weekly summary", description: "Last week in a few lines: total, top vendor, busiest day.", cols: 4, rows: 1, removable: true, displays: [d("bullets", "Bullets", "Four short lines."), d("figures", "Figures", "Four numbers in a grid.")] },
  { id: "spend-month", name: "All spend this month", description: "Card and invoices so far this month, against last month.", cols: 4, rows: 1, removable: true, displays: [d("split", "Split bar", "Total, change and a card vs invoices bar."), d("figure", "Total only", "The total and the change, large.")] },
  { id: "statement-due", name: "Statement due", description: "Days until the card statement is due, and how much.", cols: 4, rows: 1, removable: true, displays: [d("countdown", "Countdown", "Days until due, with a dot timeline."), d("amount", "Amount", "The amount due, large.")] },
  { id: "cash-out", name: "Cash out by week", description: "Money paid out in the last 4 weeks and scheduled for the next 6.", cols: 8, rows: 0, removable: true, displays: [d("chart", "Bar chart", "Paid, this week and scheduled, by week."), d("table", "Table", "Each week as a row.")] },
  { id: "sub-limits", name: "Card sub-limits", description: "The properties closest to their card sub-limit.", cols: 4, rows: 1, removable: true, displays: [d("bars", "Bars", "A usage bar for each property."), d("table", "Table", "Used, limit and percent in columns.")] },
  { id: "month-recap", name: "Month recap", description: "This month in plain English, ready to copy or email to owners.", cols: 12, rows: 0, removable: true, displays: [d("bullets", "Full recap", "Every line, with copy and email buttons."), d("headline", "Headline", "The first three lines only.")] },
];

export const WIDGET_BY_ID = Object.fromEntries(WIDGETS.map((w) => [w.id, w])) as Record<WidgetId, WidgetMeta>;

/** The display a box uses when none (or an unknown one) is saved. */
export function displayFor(id: WidgetId, key?: string): string {
  const list = WIDGET_BY_ID[id].displays;
  return list.find((x) => x.key === key)?.key ?? list[0].key;
}

export const DEFAULT_LAYOUT: WidgetId[] = ["card-balance", "attention", "coming-up", "since-last", "shortcuts"];

// ---------- New boxes ----------

/** The billing-cycle timeline that used to sit at the bottom of Card Balance. */
export function CycleWidget({ className, display = "timeline" }: { className?: string; display?: string }) {
  const card = useCardBalance();
  const autopay = useAutopay();
  const start = `${card.closesOn.slice(0, 7)}-01`;
  if (display === "countdown") {
    const total = diffDays(start, card.closesOn) + 1;
    const day = Math.min(total, Math.max(1, diffDays(start, TODAY) + 1));
    const left = Math.max(0, diffDays(TODAY, card.closesOn));
    return (
      <Card className={cn("flex flex-col overflow-hidden", className)}>
        <CardTitle>Billing cycle</CardTitle>
        <Figure value={left === 0 ? "Closes today" : `${left} ${left === 1 ? "day" : "days"} left`} size="tile" className="mt-3" />
        <p className="mt-2 text-[0.8125rem] tabular-nums text-text-secondary">
          Day {day} of {total} · closes {formatDate(card.closesOn)}
        </p>
        <p className="text-[0.8125rem] tabular-nums text-text-tertiary">
          Payment due {formatDate(card.dueDate)}
          {autopay.cardStatements ? " · Autopay" : ""}
        </p>
      </Card>
    );
  }
  return (
    <Card className={cn("flex flex-col overflow-hidden", className)}>
      <div className="flex items-center justify-between gap-3">
        <CardTitle>Billing cycle</CardTitle>
        <Link href="/card/statements" aria-label="Open card statements" className="-my-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-2 text-text-primary hover:bg-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30">
          <ArrowUpRight size="0.9375rem" strokeWidth={2} />
        </Link>
      </div>
      <div className="mt-auto">
        <BillingCycle bare start={`${card.closesOn.slice(0, 7)}-01`} today={TODAY} closes={card.closesOn} due={card.dueDate} autopay={autopay.cardStatements} />
      </div>
    </Card>
  );
}

/** Card and invoice spend for each of the last 8 weeks; this week (so far) in orange. */
export function WeeklySpendWidget({ className, display = "bars" }: { className?: string; display?: string }) {
  const { scoped } = useAllSpend();
  const weeks = useMemo(() => weeklySeries(scoped, TODAY).slice(-8), [scoped]);
  const bodyRef = useRef<HTMLDivElement>(null);
  const available = useElementRem(bodyRef);
  // The chart takes whatever height the box has left (labels need 1.75rem of it).
  const height = Math.max(64, Math.round(((available ?? 9) - 1.75) * 16));
  const last = weeks[weeks.length - 2];
  return (
    <Card className={cn("flex flex-col overflow-hidden", className)}>
      <div>
        <CardTitle>Weekly spend</CardTitle>
        {last && <p className="mt-0.5 text-[0.8125rem] tabular-nums text-text-tertiary">Card and invoices · last full week {compact(last.total)}</p>}
      </div>
      <div ref={bodyRef} className="mt-3 min-h-0 flex-1 overflow-hidden">
        {display === "table" ? (
          <SpendTable rows={[...weeks].reverse().map((w) => ({ key: w.key, label: `${w.current ? "This week" : `Week of ${w.label}`}`, card: w.card, invoices: w.invoices, total: w.total }))} />
        ) : (
        <CapsuleColumns
          height={height}
          todayLabel="This week"
          ariaLabel={`Spend by week: ${weeks.map((w) => `week of ${w.label} ${money(w.total)}`).join(", ")}`}
          data={weeks.map((w) => ({
            key: w.key,
            label: w.label,
            value: w.total,
            state: w.current ? ("current" as const) : ("past" as const),
            valueLabel: compact(w.total),
            tooltip: { title: `${formatDate(w.start)} – ${formatDate(w.end)}`, tag: w.current ? "So far" : undefined, amount: money(w.total), fact: `Card ${compact(w.card)} · invoices ${compact(w.invoices)}` },
          }))}
        />
        )}
      </div>
    </Card>
  );
}

/** Week (or any period) rows: card, invoices and total. */
export function SpendTable({ rows }: { rows: { key: string; label: string; card: number; invoices: number; total: number }[] }) {
  return (
    <table className="w-full text-[0.8125rem] tabular-nums">
      <thead>
        <tr className="text-left text-[max(11px,0.75rem)] text-text-tertiary">
          <th className="pb-1.5 font-normal">Week</th>
          <th className="pb-1.5 text-right font-normal">Card</th>
          <th className="pb-1.5 text-right font-normal">Invoices</th>
          <th className="pb-1.5 text-right font-normal">Total</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.key} className="border-t border-border">
            <td className="py-1.5 text-text-primary">{r.label}</td>
            <td className="py-1.5 text-right text-text-secondary">{compact(r.card)}</td>
            <td className="py-1.5 text-right text-text-secondary">{compact(r.invoices)}</td>
            <td className="py-1.5 text-right text-text-primary">{compact(r.total)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Last full week (Monday to Sunday) in four plain lines. */
export function WeekSummaryWidget({ className, display = "bullets" }: { className?: string; display?: string }) {
  const { scoped } = useAllSpend();
  const s = useMemo(() => {
    const start = addDays(weekStart(TODAY), -7);
    const end = addDays(start, 6);
    const week = scoped.filter((r) => r.date >= start && r.date <= end);
    const before = scoped.filter((r) => r.date >= addDays(start, -7) && r.date < start);
    const now = splitTotals(week);
    const prior = splitTotals(before).total;
    const change = prior ? ((now.total - prior) / prior) * 100 : 0;
    const top = rankVendors(week)[0];
    const byDay = Array.from({ length: 7 }, (_, i) => {
      const d = addDays(start, i);
      return { d, total: splitTotals(week.filter((r) => r.date === d)).total };
    }).sort((a, b) => b.total - a.total)[0];
    return { start, end, now, prior, change, top, byDay };
  }, [scoped]);
  const direction = s.change >= 0 ? "up" : "down";
  return (
    <Card className={cn("flex flex-col overflow-hidden", className)}>
      <div className="flex items-baseline justify-between gap-3">
        <CardTitle>Weekly summary</CardTitle>
        <span className="shrink-0 text-[0.8125rem] tabular-nums text-text-tertiary">
          {formatDate(s.start)} – {formatDate(s.end)}
        </span>
      </div>
      {display === "figures" ? (
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3">
          {[
            { label: "Spent", value: compact(s.now.total), note: s.prior ? `${direction} ${Math.abs(s.change).toFixed(0)}% on the week before` : "" },
            { label: "Card / invoices", value: `${compact(s.now.card)} / ${compact(s.now.invoices)}`, note: "" },
            { label: "Top vendor", value: s.top ? compact(s.top.total) : "–", note: s.top?.name ?? "" },
            { label: "Busiest day", value: s.byDay && s.byDay.total > 0 ? compact(s.byDay.total) : "–", note: s.byDay ? `${formatWeekday(s.byDay.d)}, ${formatDate(s.byDay.d)}` : "" },
          ].map((f) => (
            <div key={f.label} className="min-w-0">
              <dt className="text-[max(11px,0.75rem)] text-text-tertiary">{f.label}</dt>
              <dd className="mt-0.5 truncate text-[1.0625rem] font-semibold tabular-nums text-text-primary">{f.value}</dd>
              {f.note && <dd className="truncate text-[max(11px,0.75rem)] text-text-tertiary">{f.note}</dd>}
            </div>
          ))}
        </dl>
      ) : (
      <ul className="mt-3 flex list-disc flex-col gap-1.5 pl-4 text-[0.8125rem] leading-relaxed text-text-secondary marker:text-text-tertiary">
        <li>
          <span className="text-text-primary">{compact(s.now.total)}</span> spent
          {s.prior ? `, ${direction} ${Math.abs(s.change).toFixed(0)}% on the week before` : ""}
        </li>
        <li>
          Card {compact(s.now.card)} · invoices {compact(s.now.invoices)}
        </li>
        {s.top && (
          <li>
            Top vendor: {s.top.name} ({compact(s.top.total)})
          </li>
        )}
        {s.byDay && s.byDay.total > 0 && (
          <li>
            Busiest day: {formatWeekday(s.byDay.d)}, {formatDate(s.byDay.d)} ({compact(s.byDay.total)})
          </li>
        )}
      </ul>
      )}
    </Card>
  );
}

/** The properties (and Group) using the most of their card sub-limit. */
export function SubLimitsWidget({ className, display = "bars" }: { className?: string; display?: string }) {
  const card = useCardBalance();
  const { scope } = usePropertyScope();
  const rows = useMemo(
    () =>
      card.byProperty
        .filter((p) => !scope || p.owner === scope)
        .sort((a, b) => (b.limit ? b.used / b.limit : 0) - (a.limit ? a.used / a.limit : 0))
        .slice(0, 3),
    [card, scope]
  );
  const tableRows = useMemo(
    () =>
      card.byProperty
        .filter((p) => !scope || p.owner === scope)
        .sort((a, b) => (b.limit ? b.used / b.limit : 0) - (a.limit ? a.used / a.limit : 0))
        .slice(0, 5),
    [card, scope]
  );
  return (
    <Card className={cn("flex flex-col overflow-hidden", className)}>
      <div className="flex items-center justify-between gap-3">
        <CardTitle>Card sub-limits</CardTitle>
        <Link href="/card/cards" className="text-[0.8125rem] text-text-primary hover:underline">
          View cards
        </Link>
      </div>
      {display === "table" ? (
        <table className="mt-3 w-full text-[0.8125rem] tabular-nums">
          <thead>
            <tr className="text-left text-[max(11px,0.75rem)] text-text-tertiary">
              <th className="pb-1.5 font-normal">Property</th>
              <th className="pb-1.5 text-right font-normal">Used</th>
              <th className="pb-1.5 text-right font-normal">Limit</th>
              <th className="pb-1.5 text-right font-normal">%</th>
            </tr>
          </thead>
          <tbody>
            {tableRows.map((r) => (
              <tr key={r.owner} className="border-t border-border">
                <td className="max-w-0 truncate py-1.5 pr-2 text-text-primary">{r.name}</td>
                <td className="py-1.5 text-right text-text-secondary">{compact(r.used)}</td>
                <td className="py-1.5 text-right text-text-secondary">{compact(r.limit)}</td>
                <td className="py-1.5 text-right text-text-primary">{r.limit ? Math.round((r.used / r.limit) * 100) : 0}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
      <ul className="mt-3 flex flex-col gap-3">
        {rows.map((r) => (
          <li key={r.owner}>
            <p className="mb-1 truncate text-[0.8125rem] text-text-primary">{r.name}</p>
            <UsageBar size="sm" used={r.used} limit={r.limit} showLabel ariaLabel={`${r.name} card sub-limit`} />
          </li>
        ))}
      </ul>
      )}
    </Card>
  );
}

/** All spend this month as one large figure and its change on the same days last month. */
export function SpendMonthFigure({ className }: { className?: string }) {
  const s = useAllSpendThisMonth();
  return (
    <Card className={cn("flex flex-col overflow-hidden", className)}>
      <CardTitle>All spend this month</CardTitle>
      <p className="mt-0.5 text-[max(11px,0.75rem)] text-text-tertiary">Card and invoices</p>
      <Figure value={compact(s.total)} size="tile" className="mt-auto" />
      <p className="mt-2 text-[0.8125rem] tabular-nums text-text-secondary">
        {formatSignedPercent(s.deltaPct)} vs {formatDate(s.prev.start)} – {formatDate(s.prev.end)}
      </p>
    </Card>
  );
}

/** The card statement as the amount due, large. */
export function StatementAmount({ className }: { className?: string }) {
  const card = useCardBalance();
  const autopay = useAutopay();
  const { scope } = usePropertyScope();
  const amount = scope ? Math.round(card.balance * (card.shareByProperty[scope as keyof typeof card.shareByProperty] ?? 0) * 100) / 100 : card.balance;
  const days = diffDays(TODAY, card.dueDate);
  return (
    <Card className={cn("flex flex-col overflow-hidden", className)}>
      <CardTitle>Statement due</CardTitle>
      <Figure value={compact(amount)} size="tile" className="mt-auto" />
      <p className="mt-2 text-[0.8125rem] tabular-nums text-text-secondary">
        Due {formatDate(card.dueDate)} · in {days} {days === 1 ? "day" : "days"}
      </p>
      <p className="text-[0.8125rem] text-text-tertiary">{autopay.cardStatements ? "Autopay on" : "Autopay off"}</p>
    </Card>
  );
}

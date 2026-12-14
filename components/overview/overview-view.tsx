"use client";

import { isLaunchHref } from "@/lib/launch-scope";

import { NeedsYouCard } from "./needs-you";
import { ComingUpCard } from "./coming-up";

import { Accordion } from "@/components/primitives/accordion";

import { ObsidianCard } from "./obsidian-card";
import { AllSpendThisMonth } from "./all-spend";
import { WidgetBoard } from "./widget-board";
import { CycleWidget, SpendMonthFigure, SpendTable, StatementAmount, SubLimitsWidget, WeekSummaryWidget, WeeklySpendWidget, type WidgetId } from "./overview-widgets";
import { MonthRecapCard } from "@/components/shared/month-recap";


import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, ArrowUpRight, Building2, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { TODAY } from "@/lib/seed/now";
import { addDays, diffDays, parseISODate } from "@/lib/dates";
import { formatCurrency, formatDate, formatAgo, formatMonth, money, plural } from "@/lib/format";
import { dateRangeFor, type DateRangeKey } from "@/lib/date-range";
import { PROPERTIES, propertyByCode } from "@/lib/data/properties";
import { useCurrentUser } from "@/components/data/viewer-context";
import { cashOutSeries, comingUp, daysUntil, SINCE_PERIODS, sinceStart, waitingOnYou, weeklyPaidOut, type SincePeriod, type WaitingItem } from "@/lib/data/overview";
import { useRecurringItems } from "@/lib/stores/recurring-store";
import { weeklyCashOut } from "@/lib/data/cash";
import { MONTH_START, projectMonth, rangeSpend } from "@/lib/data/property-spend";
import { useBills, useVendorRequests, useVendors } from "@/lib/stores/billpay-store";
import { useCardTxns } from "@/lib/stores/card-store";
import { useAutopay } from "@/lib/stores/payments-store";
import { useCardBalance, useLedger, useLoans } from "@/lib/stores/derived";
import { useBellNotifications } from "@/lib/notifications-store";
import { eventById } from "@/lib/config/notification-events";
import { usePropertyRows, totalOf, useSpendInputs } from "@/components/properties/use-property-data";
import { usePropertyScope, PropertyScopePill } from "@/components/shared/property-scope-pill";
import { useSimulatedLoading } from "@/hooks/use-simulated-loading";
import { PageHeader, todayEyebrow } from "@/components/shared/page-header";
import { Card, CardLabel, CardTitle } from "@/components/primitives/card";
import { Figure } from "@/components/primitives/figure";
import { Pill } from "@/components/primitives/pill";
import { Skeleton } from "@/components/primitives/skeleton";
import { DataTable, EntityCell, type Column } from "@/components/primitives/table";
import { CapsuleColumns, INK, LAVENDER, Legend, ORANGE } from "@/components/charts/grammar";
import { UsageBar } from "@/components/primitives/usage-bar";
import { urgencyColor, urgencyFor } from "@/lib/chart-colors";

/** Compact money with a lowercase k, as the hero draws it ("$164.0k"). */
const compact = (v: number) => formatCurrency(v, { compact: true }).replace(/K$/, "k");
export function OverviewView() {
  const loading = useSimulatedLoading();
  const { scope } = usePropertyScope();
  const property = scope ? propertyByCode(scope) : null;
  const [adding, setAdding] = useState(false);

  // Every box on the page, by id and display. The board decides which are shown, where, and how.
  const render = (id: WidgetId, display: string): React.ReactNode => {
    switch (id) {
      case "card-balance":
        return <CardBalanceHero className="lg:h-full" display={display} />;
      case "attention":
        return <NeedsYou loading={loading} className="lg:h-full lg:min-h-0" display={display} />;
      case "coming-up":
        return <ComingUp loading={loading} className="lg:h-full lg:min-h-0" display={display} />;
      case "since-last":
        return <SinceLast loading={loading} display={display} />;
      case "shortcuts":
        return <Shortcuts onAdd={() => setAdding(true)} display={display} />;
      case "cycle":
        return <CycleWidget className="lg:h-full" display={display} />;
      case "spend-weekly":
        return <WeeklySpendWidget className="lg:h-full" display={display} />;
      case "week-summary":
        return <WeekSummaryWidget className="lg:h-full" display={display} />;
      case "spend-month":
        return display === "figure" ? <SpendMonthFigure className="lg:h-full" /> : <AllSpendThisMonth className="lg:h-full" />;
      case "statement-due":
        return display === "amount" ? <StatementAmount className="lg:h-full" /> : <DeferredStatementDue loading={loading} className="lg:h-full lg:overflow-hidden" />;
      case "cash-out":
        return <DeferredCashOutByWeek loading={loading} display={display} />;
      case "sub-limits":
        return <SubLimitsWidget className="lg:h-full" display={display} />;
      case "month-recap":
        return <MonthRecapCard scope={scope} limit={display === "headline" ? 3 : undefined} />;
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        eyebrow={todayEyebrow()}
        title="Overview"
        subtitle={property ? `${property.name} · ${property.city}, ${property.state}` : `Hotelify Group · ${PROPERTIES.length} properties`}
        right={
          <>
            <PropertyScopePill />
          </>
        }
      />
      <WidgetBoard render={render} addOpen={adding} onAddOpenChange={setAdding} />
    </div>
  );
}

const SHORTCUTS = [
  ["/expenses?tab=missing", "Add missing receipts"],
  ["/expenses", "Review expenses"],
  ["/billpay/approvals", "Review vendor bills"],
  ["/card/transactions", "Transactions & trends"],
] as const;

function Shortcuts({ onAdd, display = "pills" }: { onAdd: () => void; display?: string }) {
  if (display === "list") {
    return (
      <Card>
        <CardTitle>Shortcuts</CardTitle>
        <ul className="mt-3 flex flex-col">
          {SHORTCUTS.map(([href, label]) => (
            <li key={href} className="border-t border-border first:border-t-0">
              <Link href={href} className="flex items-center justify-between py-2 text-[0.8125rem] text-text-primary hover:underline">
                {label}
                <ArrowRight size="0.8125rem" className="text-text-tertiary" aria-hidden />
              </Link>
            </li>
          ))}
          <li className="border-t border-border">
            <button type="button" onClick={onAdd} className="flex w-full items-center justify-between py-2 text-left text-[0.8125rem] font-semibold text-text-primary hover:underline">
              Add a box
              <ArrowRight size="0.8125rem" className="text-text-tertiary" aria-hidden />
            </button>
          </li>
        </ul>
      </Card>
    );
  }
  return (
    <Card>
      <CardTitle>Shortcuts</CardTitle>
      <div className="mt-4 flex flex-wrap gap-3">
        {SHORTCUTS.map(([href, label]) => (
          <Link key={href} href={href} className="press rounded-full bg-surface-2 px-4 py-2 text-[0.8125rem] text-text-primary hover:underline">
            {label}
          </Link>
        ))}
        <button type="button" onClick={onAdd} className="press rounded-full bg-text-primary px-4 py-2 text-[0.8125rem] text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30">
          Add a box
        </button>
      </div>
    </Card>
  );
}

// ---------- Row 1 ----------

/** Card balance in scope: the open statement, or a property's share of it against its sub-limit. */
export function useScopedCardBalance() {
  const card = useCardBalance();
  const { scope } = usePropertyScope();
  return useMemo(() => {
    if (!scope) return { balance: card.balance, pending: card.pending, posted: card.balance - card.pending, available: card.available, limit: card.limit, dueDate: card.dueDate, scoped: false };
    const row = card.byProperty.find((p) => p.owner === scope);
    const used = row?.used ?? 0;
    const pending = Math.round(card.openTxns.filter((t) => t.propertyCode === scope && t.status === "pending").reduce((s, t) => s + t.amount, 0) * 100) / 100;
    const limit = row?.limit ?? 0;
    return { balance: used, pending, posted: used - pending, available: Math.max(0, limit - used), limit, dueDate: card.dueDate, scoped: true };
  }, [card, scope]);
}

function NeedsYou({ loading, className, display }: { loading: boolean; className?: string; display?: string }) {
  const waiting = useWaitingOnYou();
  const upcoming = useComingUp();
  const items = useMemo(() => {
    // Anything from Coming up whose day has arrived moves here, ahead of the usual queues.
    const today: WaitingItem[] = upcoming
      .filter((i) => i.date === TODAY)
      .map((i) => ({ key: `due:${i.id}` as const, title: i.title, count: 1, amount: i.amount, href: i.href, dueToday: true }));
    // Queues with nothing in them go last, so the half-height box leads with real work.
    const sorted = [...waiting.filter((w) => w.count > 0), ...waiting.filter((w) => w.count === 0)];
    return [...today, ...sorted];
  }, [waiting, upcoming]);
  return <NeedsYouCard items={items} loading={loading} className={className} display={display} />;
}

function ComingUp({ loading, className, display }: { loading: boolean; className?: string; display?: string }) {
  const upcoming = useComingUp();
  const ahead = useMemo(() => upcoming.filter((i) => i.date > TODAY), [upcoming]);
  return <ComingUpCard items={ahead} loading={loading} className={className} display={display} />;
}

/** Dated items from invoices, the card statement and recurring charges, today through 14 days out. */
export function useComingUp() {
  const bills = useBills();
  const vendors = useVendors();
  const recurring = useRecurringItems();
  const b = useScopedCardBalance();
  const card = useCardBalance();
  const autopay = useAutopay();
  const { scope } = usePropertyScope();
  return useMemo(
    () => comingUp({ bills, vendors, recurring, scope, card: { amount: b.balance, closesOn: card.closesOn, paysOn: card.paysOn, autopay: autopay.cardStatements } }),
    [bills, vendors, recurring, scope, b.balance, card.closesOn, card.paysOn, autopay.cardStatements]
  );
}

function CardBalanceHero({ className, display = "card" }: { className?: string; display?: string }) {
  const b = useScopedCardBalance();
  const { scope } = usePropertyScope();
  const property = scope ? propertyByCode(scope) : undefined;
  return (
    <section data-card="" aria-label="Card Balance" className={cn("first-row-tile info-surface relative flex flex-col rounded-[1.375rem] bg-surface-1 p-6 shadow-card", className)}>
      <div className="flex items-center justify-between gap-3">
        <CardTitle>Card Balance</CardTitle>
        <div className="flex items-center gap-3">
          <Link href="/card/statements" aria-label="Open card statements" className="-my-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-2 text-text-primary hover:bg-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30">
            <ArrowUpRight size="0.9375rem" strokeWidth={2} />
          </Link>
        </div>
      </div>

      <div className="mt-4 flex flex-1 flex-wrap items-center gap-x-8 gap-y-5">
        {display !== "balance" && <ObsidianCard motion={false} holder={property ? property.name : "Hotelify Group"} detail={property ? `${property.city}, ${property.state}` : `${PROPERTIES.length} properties`} />}
        <div className="min-w-[14rem] flex-1">
          <Figure value={compact(b.balance)} size="hero" />
          <p className="mt-3 text-[0.8125rem] tabular-nums text-text-secondary">
            {compact(b.available)} of {compact(b.limit)} available{b.scoped ? " on sub-limit" : ""}
          </p>
          <ul className="mt-1 flex flex-wrap gap-x-3 text-[max(11px,0.75rem)] tabular-nums text-text-tertiary">
            <li>{compact(b.posted)} posted</li>
            <li>{compact(b.pending)} pending</li>
          </ul>
          <UsageBar className="mt-3" used={b.balance} limit={b.limit} ariaLabel={b.scoped ? "Card sub-limit used" : "Card limit used"} />
          <div className="mt-5 flex flex-wrap gap-2">
            <Link href="/payments/new" className="press inline-flex h-9 items-center rounded-full bg-text-primary px-4 text-[0.8125rem] font-normal text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30">
              Repay card
            </Link>
            <Link href="/card/cards" className="press inline-flex h-9 items-center rounded-full bg-surface-2 px-4 text-[0.8125rem] text-text-primary hover:bg-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30">
              View cards
            </Link>
          </div>
        </div>
      </div>

    </section>
  );
}

/** Month-to-date spend in scope, with daily spend for October and September. */
export function useSpendInScope() {
  const { rows, group } = usePropertyRows();
  const { scope } = usePropertyScope();
  return useMemo(() => {
    const scoped = scope ? rows.filter((r) => r.p.code === scope) : rows;
    const total = scope ? { ...scoped[0], pace: scoped[0].pace } : totalOf(rows, group);
    const daily = scope ? scoped[0].daily.oct : rows.reduce((acc, r) => acc.map((v, i) => v + (r.daily.oct[i] ?? 0)), group.daily.oct.slice());
    return { mtd: total.spendMtd, prior: total.spendPrior, vsPriorPct: total.vsPriorPct, daily, projected: projectMonth(total.spendMtd), rows: scoped };
  }, [rows, group, scope]);
}

// ---------- Row 2 ----------

export function DeferredCashOutByWeek({ loading, className, display = "chart" }: { loading: boolean; className?: string; display?: string }) {
  const bills = useBills();
  const loans = useLoans();
  const ledger = useLedger();
  const card = useCardBalance();
  const { scope } = usePropertyScope();
  const series = useMemo(() => {
    const past = weeklyPaidOut(ledger, bills, scope, card.shareByProperty);
    const ahead = weeklyCashOut(bills, loans, { amount: card.balance, dueDate: card.paysOn, shareByProperty: card.shareByProperty }, scope);
    return cashOutSeries(past, ahead);
  }, [ledger, bills, loans, card, scope]);
  const fact = (b: (typeof series)[number]) => {
    if (b.state === "past") return b.count ? plural(b.count, "payment") : "No payments";
    const p = b.parts!;
    const parts = [p.ach && `ACH ${compact(p.ach)}`, p.flexpay && `FlexPay ${compact(p.flexpay)}`, p.card && `Card ${compact(p.card)}`].filter(Boolean);
    return parts.length ? parts.join(" · ") : "Nothing scheduled";
  };
  const paid = series.filter((b) => b.state === "past").reduce((s, b) => s + b.amount, 0);
  const scheduled = series.filter((b) => b.state !== "past").reduce((s, b) => s + b.amount, 0);
  return (
    <Card className={className}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <CardTitle>Cash out, by week</CardTitle>
          <p className="mt-1 text-[0.8125rem] text-text-tertiary">
            {compact(paid)} paid in 4 weeks · {compact(scheduled)} to go out in 6
          </p>
        </div>
        <Legend items={[{ label: "Paid", color: INK }, { label: "This week", color: ORANGE }, { label: "Scheduled", color: LAVENDER }]} />
      </div>
      {loading ? (
        <OverviewSkeleton chart={240} />
      ) : display === "table" ? (
        <table className="mt-4 w-full text-[0.8125rem] tabular-nums">
          <thead>
            <tr className="text-left text-[max(11px,0.75rem)] text-text-tertiary">
              <th className="pb-1.5 font-normal">Week</th>
              <th className="pb-1.5 font-normal">Status</th>
              <th className="pb-1.5 text-right font-normal">Amount</th>
            </tr>
          </thead>
          <tbody>
            {series.map((b) => (
              <tr key={b.weekStart} className="border-t border-border">
                <td className="py-1.5 text-text-primary">
                  {formatDate(b.weekStart)} – {formatDate(b.weekEnd)}
                </td>
                <td className={cn("py-1.5", b.state === "current" ? "text-accent-ink" : "text-text-secondary")}>{b.state === "past" ? "Paid" : b.state === "current" ? "This week" : "Scheduled"}</td>
                <td className="py-1.5 text-right text-text-primary">{compact(b.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <CapsuleColumns
          className="mt-6"
          height={176}
          todayLabel="This week"
          ariaLabel="Cash out by week: four weeks paid, this week, and five weeks scheduled"
          data={series.map((b) => ({
            key: b.weekStart,
            label: formatDate(b.weekStart),
            value: b.amount,
            state: b.state,
            valueLabel: compact(b.amount),
            tooltip: { title: `${formatDate(b.weekStart)} – ${formatDate(b.weekEnd)}`, tag: b.state === "past" ? "Paid" : b.state === "current" ? "This week" : "Scheduled", amount: money(b.amount), fact: fact(b) },
          }))}
        />
      )}
    </Card>
  );
}

export function DeferredStatementDue({ loading, className }: { loading: boolean; className?: string }) {
  const card = useCardBalance();
  const autopay = useAutopay();
  const { scope } = usePropertyScope();
  const days = daysUntil(card.dueDate);
  const amount = scope ? Math.round(card.balance * (card.shareByProperty[scope as keyof typeof card.shareByProperty] ?? 0) * 100) / 100 : card.balance;
  const stripDays = diffDays(TODAY, card.dueDate) + 1;
  return (
    <Card className={cn("flex flex-col", className)}>
      <div className="flex items-start justify-between gap-3">
        <CardLabel>Statement due</CardLabel>
        {autopay.cardStatements ? <Pill tone="positive">Autopay on</Pill> : <Pill tone="neutral">Autopay off</Pill>}
      </div>
      {loading ? (
        <OverviewSkeleton lines={[40, 18, 18]} chart={24} />
      ) : (
        <>
          <Figure value={`${days} days`} size="tile" className="mt-3" />
          <p className="mt-3 text-[0.8125rem] tabular-nums text-text-primary">
            {compact(amount)}
            {scope && <span className="text-text-tertiary"> · {propertyByCode(scope)?.name} share</span>}
          </p>
          <p className="text-[0.8125rem] text-text-tertiary">
            {formatMonth("2026-10")} statement · due {formatDate(card.dueDate)}
          </p>
          <div className="mt-auto pt-6">
            <div className="relative flex items-center justify-between" role="img" aria-label={`${days} days from today to the due date, ${formatDate(card.dueDate)}`}>
              <span className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-track" aria-hidden />
              {Array.from({ length: stripDays }, (_, i) => {
                const d = addDays(TODAY, i);
                const isDue = i === stripDays - 1;
                const isToday = i === 0;
                const weekStart = parseISODate(d).getUTCDay() === 1;
                return (
                  <span
                    key={d}
                    style={isDue ? { backgroundColor: urgencyColor(urgencyFor(days)), boxShadow: `0 0 0 0.25rem color-mix(in srgb, ${urgencyColor(urgencyFor(days))} 18%, transparent)` } : undefined}
                    className={cn("relative rounded-full", isDue ? "h-2.5 w-2.5" : isToday ? "h-2 w-2 bg-text-primary" : weekStart ? "h-1.5 w-1.5 bg-text-tertiary" : "h-1 w-1 bg-border-strong")}
                    aria-hidden
                  />
                );
              })}
            </div>
            <div className="mt-2 flex justify-between text-[max(11px,0.75rem)] text-text-tertiary">
              <span>Today</span>
              <span className="font-normal text-text-primary">{formatDate(card.dueDate)}</span>
            </div>
          </div>
        </>
      )}
    </Card>
  );
}

// ---------- Row 3 ----------

export function useWaitingOnYou() {
  const bills = useBills();
  const requests = useVendorRequests();
  const txns = useCardTxns();
  const { scope } = usePropertyScope();
  const userId = useCurrentUser().id;
  return useMemo(() => waitingOnYou({ bills, requests, txns, userId, scope, monthStart: MONTH_START }), [bills, requests, txns, scope, userId]);
}


const DOT_FOR_EVENT: Record<string, string> = {
  "card-declined": "var(--color-negative)",
  "vcc-declined": "var(--color-negative)",
  "payment-failed": "var(--color-negative)",
  "connection-degraded": "var(--color-negative)",
  autopay: LAVENDER,
  "statement-ready": INK,
  "card-posted": INK,
  "payment-sent": INK,
  "bill-approved": INK,
  reimbursement: INK,
  "card-shipped": INK,
  "card-changed": INK,
  "policy-updated": INK,
  security: INK,
  legal: INK,
};

/** Bell notifications in scope since the start of the chosen period (last Monday by default). */
export function useSinceLast(period: SincePeriod = "week") {
  const all = useBellNotifications(useCurrentUser().id);
  const { scope } = usePropertyScope();
  return useMemo(() => {
    const since = sinceStart(period);
    return all.filter((n) => n.at.slice(0, 10) >= since && (!scope || n.propertyCode === null || n.propertyCode === scope));
  }, [all, scope, period]);
}

/** Kept for callers that still ask for last Monday. */
export function useSinceLastMonday() {
  return useSinceLast("week");
}

const PERIOD_LABEL: Record<SincePeriod, string> = { day: "Day", week: "Week", month: "Month" };

/** The word in "Since last [week ▾]": a small round pill that opens Day / Week / Month. */
function PeriodPicker({ value, onChange }: { value: SincePeriod; onChange: (p: SincePeriod) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="relative inline-flex">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
        className="press inline-flex items-center gap-1 rounded-full bg-surface-2 py-0.5 pl-2.5 pr-2 text-[1.0625rem] font-semibold tracking-[-0.01em] text-text-primary hover:bg-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30"
      >
        {value}
        <ChevronDown size="0.875rem" className={cn("text-text-tertiary transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <>
          <span className="fixed inset-0 z-30" onClick={() => setOpen(false)} aria-hidden />
          <span role="listbox" aria-label="Period" className="absolute left-0 top-[calc(100%+0.375rem)] z-40 block w-36 overflow-hidden animate-drop-in rounded-[1.125rem] bg-surface-elevated p-1.5 shadow-pop">
            {SINCE_PERIODS.map((p) => (
              <button
                key={p}
                type="button"
                role="option"
                aria-selected={p === value}
                onClick={() => {
                  onChange(p);
                  setOpen(false);
                }}
                className={cn(
                  "block w-full rounded-[0.625rem] px-3 py-2 text-left text-[0.8125rem] font-normal leading-snug tracking-normal transition-colors hover:bg-surface-2",
                  p === value ? "text-text-primary" : "text-text-secondary hover:text-text-primary"
                )}
              >
                {PERIOD_LABEL[p]}
              </button>
            ))}
          </span>
        </>
      )}
    </span>
  );
}

function SinceLast({ loading, className, display = "timeline" }: { loading: boolean; className?: string; display?: string }) {
  const [period, setPeriod] = useState<SincePeriod>("week");
  const items = useSinceLast(period);
  const since = sinceStart(period);
  return (
    <Accordion
      id="since-last-monday"
      className={className}
      title="Since last"
      titleAddon={<PeriodPicker value={period} onChange={setPeriod} />}
      ariaLabel={`Since last ${period}`}
      summary={items[0] ? `${plural(items.length, "event")} · latest: ${eventById(items[0].eventId).label.replace(/\s*\{threshold\}/, "")}, ${formatAgo(items[0].at)}` : `No activity since ${formatDate(since)}`}
    >
      {loading ? (
        <OverviewSkeleton rows={5} />
      ) : display === "summary" ? (
        <SinceSummary items={items} since={since} />
      ) : (
        <ol className="relative flex flex-col">
          {items.slice(0, 5).map((n, i, arr) => (
            <li key={n.id} className="relative flex gap-3 pb-4 last:pb-0">
              {i < arr.length - 1 && <span className="absolute left-[0.1875rem] top-3 h-full w-px bg-border" aria-hidden />}
              <span className="relative mt-1.5 h-[0.4375rem] w-[0.4375rem] shrink-0 rounded-full" style={{ backgroundColor: DOT_FOR_EVENT[n.eventId] ?? ORANGE }} aria-hidden />
              <Link href={isLaunchHref(n.href) ? n.href : "/overview"} className="min-w-0 flex-1 rounded-md hover:opacity-80">
                <span className="block truncate text-[0.8125rem] text-text-primary">{eventById(n.eventId).label.replace(/\s*\{threshold\}/, "")}</span>
                <span className="block truncate text-[max(11px,0.75rem)] text-text-tertiary">
                  {n.fact} · {formatAgo(n.at)}
                </span>
              </Link>
            </li>
          ))}
          {items.length === 0 && <li className="text-[0.8125rem] text-text-tertiary">No activity since {formatDate(since)}.</li>}
        </ol>
      )}
    </Accordion>
  );
}

/** How many of each kind of event, most first. */
function SinceSummary({ items, since }: { items: ReturnType<typeof useSinceLast>; since: string }) {
  const groups = useMemo(() => {
    const m = new Map<string, { label: string; count: number; color: string }>();
    for (const n of items) {
      const label = eventById(n.eventId).label.replace(/\s*\{threshold\}/, "");
      const g = m.get(label) ?? { label, count: 0, color: DOT_FOR_EVENT[n.eventId] ?? ORANGE };
      g.count += 1;
      m.set(label, g);
    }
    return [...m.values()].sort((a, b) => b.count - a.count);
  }, [items]);
  if (!groups.length) return <p className="text-[0.8125rem] text-text-tertiary">No activity since {formatDate(since)}.</p>;
  return (
    <ul className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">
      {groups.map((g) => (
        <li key={g.label} className="flex items-center gap-3 border-t border-border py-2 text-[0.8125rem]">
          <span className="h-[0.4375rem] w-[0.4375rem] shrink-0 rounded-full" style={{ backgroundColor: g.color }} aria-hidden />
          <span className="min-w-0 flex-1 truncate text-text-primary">{g.label}</span>
          <span className="tabular-nums text-text-secondary">{g.count}</span>
        </li>
      ))}
    </ul>
  );
}

export function useSpendBySourceInRange(rangeKey: DateRangeKey) {
  const inputs = useSpendInputs();
  const { scope } = usePropertyScope();
  return useMemo(() => {
    const range = dateRangeFor(rangeKey, TODAY);
    const owners = scope ? [scope as (typeof PROPERTIES)[number]["code"]] : [...PROPERTIES.map((p) => p.code), "GROUP" as const];
    const totals = { bill: 0, card: 0, expense: 0 };
    for (const o of owners) {
      const r = rangeSpend(o, inputs, range.start, range.end);
      totals.bill += r.bySource.bill;
      totals.card += r.bySource.card;
      totals.expense += r.bySource.expense;
    }
    return { range, bySource: { bill: Math.round(totals.bill * 100) / 100, card: Math.round(totals.card * 100) / 100, expense: Math.round(totals.expense * 100) / 100 } };
  }, [inputs, scope, rangeKey]);
}

// ---------- Row 4 ----------

type StripRow = { code: string; name: string; city: string; mtd: number; cpor: number; used: number; limit: number };

export function DeferredPropertiesStrip({ loading, className }: { loading: boolean; className?: string }) {
  const router = useRouter();
  const s = useSpendInScope();
  const card = useCardBalance();
  const allRows: StripRow[] = s.rows.map((r) => {
    const sub = card.byProperty.find((b) => b.owner === r.p.code);
    return { code: r.p.code, name: r.p.name, city: `${r.p.city}, ${r.p.state}`, mtd: r.spendMtd, cpor: r.cpor, used: sub?.used ?? 0, limit: sub?.limit ?? 0 };
  });
  // The five biggest spenders here; "All properties" has the rest.
  const rows = [...allRows].sort((a, b) => b.mtd - a.mtd).slice(0, 5);
  const columns: Column<StripRow>[] = [
    { key: "name", header: "Property", render: (r) => <EntityCell avatarName={r.name} icon={Building2} name={r.name} sub={r.city} />, sortValue: (r) => r.name },
    { key: "mtd", header: "Spend, MTD", align: "right", render: (r) => compact(r.mtd), sortValue: (r) => r.mtd },
    { key: "cpor", header: "Cost per occupied room", align: "right", render: (r) => money(r.cpor), sortValue: (r) => r.cpor },
    {
      key: "card",
      header: "Card sub-limit",
      render: (r) => (
        <UsageBar size="sm" used={r.used} limit={r.limit} showLabel className="min-w-[12.5rem] max-w-[16.25rem]" ariaLabel={`${r.name} card sub-limit`} />
      ),
      sortValue: (r) => (r.limit ? r.used / r.limit : 0),
    },
  ];
  return (
    <Card className={cn("p-0", className)}>
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 pb-2 pt-6">
        <div className="flex items-baseline gap-2.5">
          <CardTitle>Properties</CardTitle>
          <span className="text-[0.8125rem] tabular-nums text-text-tertiary">
            {plural(allRows.length, "property", "properties")} · {compact(allRows.reduce((t, r) => t + r.mtd, 0))} MTD
          </span>
        </div>
        <Link href="/properties" className="press inline-flex h-8 items-center gap-1.5 rounded-full bg-surface-2 px-3.5 text-[0.8125rem] font-normal text-text-primary hover:bg-[#ebe9e5]">
          All properties
          <ArrowRight size="0.8125rem" />
        </Link>
      </div>
      <div className="pb-3">
        <DataTable ariaLabel="Properties" columns={columns} data={rows} rowKey={(r) => r.code} density="compact" loading={loading} initialSortKey="mtd" onRowClick={(r) => router.push(`/properties/${r.code}`)} />
      </div>
    </Card>
  );
}

// ---------- Skeleton ----------

/** Skeleton blocks in the same places, and at the same heights, as the content they stand in for. */
function OverviewSkeleton({ lines = [], chart, rows }: { lines?: number[]; chart?: number; rows?: number }) {
  return (
    <div className="mt-3 flex flex-1 flex-col gap-3" role="status" aria-label="Loading">
      {lines.map((h, i) => (
        <div key={i} className="flex items-center" style={{ height: h }}>
          <Skeleton className={i === 0 ? "h-[75%] w-40 rounded-[0.625rem]" : "h-3 w-32"} />
        </div>
      ))}
      {rows !== undefined &&
        Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex h-[3.25rem] items-center gap-3">
            <Skeleton className="h-8 w-8 shrink-0" />
            <div className="flex flex-1 flex-col gap-1.5">
              <Skeleton className="h-3 w-2/3" />
              <Skeleton className="h-2.5 w-1/3" />
            </div>
          </div>
        ))}
      {chart !== undefined && (
        <div className="mt-auto flex items-end gap-2" style={{ height: chart }}>
          {chart > 60
            ? [52, 61, 61, 56, 64, 92, 57, 56, 64, 96, 58, 30].map((h, i) => <Skeleton key={i} className="w-full flex-1 rounded-[0.25rem]" style={{ height: `${h}%` }} />)
            : <Skeleton className="h-full w-full rounded-[0.25rem]" />}
        </div>
      )}
    </div>
  );
}

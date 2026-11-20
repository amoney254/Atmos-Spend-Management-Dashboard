"use client";

import { AgentStatusLine } from "@/components/agents/agent-timeline";
import { useFollowUps } from "@/lib/stores/agents-store";
import { receiptAgentStats } from "@/lib/data/agents";

import { useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowRight, Building2, CreditCard, FilePen, FileText, Store } from "lucide-react";
import { cn } from "@/lib/utils";
import { TODAY } from "@/lib/seed/now";
import { addDays, diffDays, parseISODate } from "@/lib/dates";
import { formatCurrency, formatDate, formatAgo, formatMonth, formatSignedPercent, money, plural } from "@/lib/format";
import { dateRangeFor, isDateRangeKey, type DateRangeKey } from "@/lib/date-range";
import { PROPERTIES, propertyByCode } from "@/lib/data/properties";
import { CURRENT_USER, CURRENT_USER_ID } from "@/lib/data/users";
import { cashOutSeries, daysUntil, lastMonday, niceDotUnit, spendDots, waitingOnYou, weeklyPaidOut, type WaitingItem } from "@/lib/data/overview";
import { weeklyCashOut } from "@/lib/data/cash";
import { DAYS_IN_MONTH, MONTH_START, PRIOR_MONTH, projectMonth, rangeSpend } from "@/lib/data/property-spend";
import { useBills, useVendorRequests } from "@/lib/stores/billpay-store";
import { useCardTxns } from "@/lib/stores/card-store";
import { useAutopay } from "@/lib/stores/payments-store";
import { useCardBalance, useLedger, useLoans } from "@/lib/stores/derived";
import { useBellNotifications } from "@/lib/notifications-store";
import { eventById } from "@/lib/config/notification-events";
import { usePropertyRows, totalOf, useSpendInputs } from "@/components/properties/use-property-data";
import { usePropertyScope, PropertyScopePill } from "@/components/shared/property-scope-pill";
import { DateRangePill } from "@/components/shared/date-range-pill";
import { useQueryParams } from "@/hooks/use-query-state";
import { useSimulatedLoading } from "@/hooks/use-simulated-loading";
import { PageHeader, todayEyebrow } from "@/components/shared/page-header";
import { Card, CardLabel, CardTitle } from "@/components/primitives/card";
import { Figure } from "@/components/primitives/figure";
import { PhotoLegend, PhotoTile } from "@/components/primitives/photo-tile";
import { Pill } from "@/components/primitives/pill";
import { DeltaPill } from "@/components/primitives/delta";
import { Avatar } from "@/components/primitives/avatar";
import { Skeleton } from "@/components/primitives/skeleton";
import { AtmospherePhoto } from "@/components/primitives/empty-state";
import { DataTable, EntityCell, type Column } from "@/components/primitives/table";
import { CapsuleColumns, DotHistogram, INK, LAVENDER, Legend, ORANGE, SegmentBar } from "@/components/charts/grammar";
import { UsageBar } from "@/components/primitives/usage-bar";
import { urgencyColor, urgencyFor } from "@/lib/chart-colors";

/** Compact money with a lowercase k, as the hero draws it ("$164.0k"). */
const compact = (v: number) => formatCurrency(v, { compact: true }).replace(/K$/, "k");
const GREETINGS = [
  { part: "morning", text: "Good morning" },
  { part: "day", text: "Good afternoon" },
  { part: "evening", text: "Good evening" },
] as const;

/** All three greetings render; CSS shows the one for <html data-daypart> (evening covers dusk and night). */
function Greeting() {
  const first = CURRENT_USER.name.split(" ")[0];
  return (
    <>
      {GREETINGS.map((g) => (
        <span key={g.part} className="greeting" data-greeting={g.part}>
          {g.text}, {first}
        </span>
      ))}
    </>
  );
}

export function OverviewView() {
  const loading = useSimulatedLoading();
  const { scope } = usePropertyScope();
  const { get, set } = useQueryParams();
  const rangeKey: DateRangeKey = isDateRangeKey(get("range")) ? (get("range") as DateRangeKey) : "mtd";
  const property = scope ? propertyByCode(scope) : null;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        eyebrow={todayEyebrow()}
        title={<Greeting />}
        subtitle={property ? `${property.name} · ${property.city}, ${property.state}` : `Hotelify Group · ${PROPERTIES.length} properties`}
        right={
          <>
            <PropertyScopePill />
            <DateRangePill value={rangeKey} onChange={(v) => set({ range: v === "mtd" ? null : v })} />
          </>
        }
      />
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
        <CardBalanceHero />
        <SpentThisMonth loading={loading} className="lg:col-span-5" />
        <CashOutByWeek loading={loading} className="lg:col-span-8" />
        <StatementDue loading={loading} className="lg:col-span-4" />
        <WaitingOnYou loading={loading} className="lg:col-span-6 xl:col-span-5" />
        <SinceLastMonday loading={loading} className="lg:col-span-6 xl:col-span-4" />
        <WhereSpendGoes rangeKey={rangeKey} loading={loading} className="lg:col-span-12 xl:col-span-3" />
        <PropertiesStrip loading={loading} className="lg:col-span-12" />
      </div>
    </div>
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

function CardBalanceHero() {
  const b = useScopedCardBalance();
  return (
    <PhotoTile
      photo="sunset-clouds"
      label="Card balance"
      href="/card/statements"
      hrefLabel="Open card statements"
      value={compact(b.balance)}
      preload
      sizes="(min-width: 1024px) 58vw, 100vw"
      className="lg:col-span-7"
    >
      <PhotoLegend
        items={[
          { label: `${compact(b.posted)} posted`, color: "#fff" },
          { label: `${compact(b.pending)} pending`, color: "var(--color-accent)" },
          { label: `${compact(b.available)} available${b.scoped ? " on sub-limit" : ""}`, color: "rgba(255,255,255,.35)" },
        ]}
      />
      <UsageBar onPhoto className="mt-3" used={b.balance} limit={b.limit} ariaLabel={b.scoped ? "Card sub-limit used" : "Card limit used"} />
    </PhotoTile>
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

function SpentThisMonth({ loading, className }: { loading: boolean; className?: string }) {
  const s = useSpendInScope();
  const maxDay = Math.max(...s.daily, s.projected / DAYS_IN_MONTH);
  const perDot = niceDotUnit(maxDay, 9);
  const dots = spendDots(s.daily, s.projected, DAYS_IN_MONTH, perDot);
  return (
    <Card className={cn("flex flex-col", className)}>
      <div className="flex items-start justify-between gap-3">
        <CardLabel>Spent this month</CardLabel>
        <Legend items={[{ label: "Actual", color: INK }, { label: "Projected", color: LAVENDER }]} />
      </div>
      {loading ? (
        <OverviewSkeleton lines={[40, 22]} chart={110} />
      ) : (
        <>
          <Figure value={formatCurrency(s.mtd)} size="tile" className="mt-3" />
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[12px] text-text-tertiary">
            <DeltaPill value={s.vsPriorPct}>{formatSignedPercent(s.vsPriorPct)}</DeltaPill>
            vs {formatDate(PRIOR_MONTH.start)} – {formatDate(addDays(PRIOR_MONTH.start, s.daily.length - 1))}
          </div>
          <DotHistogram
            className="mt-auto pt-6"
            ariaLabel={`Daily spend, October 1 to ${formatDate(TODAY)}, then projected`}
            columns={dots.map((d) => ({ key: String(d.day), dots: Math.max(d.dots, d.amount > 0 ? 1 : 0), projected: d.projected, title: `Oct ${d.day}: ${compact(d.amount)}${d.projected ? " projected" : ""}` }))}
          />
          <div className="mt-2 flex justify-between text-[11px] text-text-tertiary">
            <span>Oct 1</span>
            <span>Oct 31</span>
          </div>
          <p className="mt-3 text-[12px] text-text-tertiary">
            Each dot is about {compact(perDot)} · {compact(s.projected)} projected for October
          </p>
        </>
      )}
    </Card>
  );
}

// ---------- Row 2 ----------

function CashOutByWeek({ loading, className }: { loading: boolean; className?: string }) {
  const bills = useBills();
  const loans = useLoans();
  const ledger = useLedger();
  const card = useCardBalance();
  const { scope } = usePropertyScope();
  const series = useMemo(() => {
    const past = weeklyPaidOut(ledger, bills, scope, card.shareByProperty);
    const ahead = weeklyCashOut(bills, loans, { amount: card.balance, dueDate: card.dueDate, shareByProperty: card.shareByProperty }, scope);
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
          <p className="mt-1 text-[13px] text-text-tertiary">
            {compact(paid)} paid in 4 weeks · {compact(scheduled)} to go out in 6
          </p>
        </div>
        <Legend items={[{ label: "Paid", color: INK }, { label: "This week", color: ORANGE }, { label: "Scheduled", color: LAVENDER }]} />
      </div>
      {loading ? (
        <OverviewSkeleton chart={240} />
      ) : (
        <CapsuleColumns
          className="mt-6"
          height={176}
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

function StatementDue({ loading, className }: { loading: boolean; className?: string }) {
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
          <p className="mt-3 text-[14px] tabular-nums text-text-primary">
            {money(amount)}
            {scope && <span className="text-text-tertiary"> · {propertyByCode(scope)?.name} share</span>}
          </p>
          <p className="text-[13px] text-text-tertiary">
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
                    style={isDue ? { backgroundColor: urgencyColor(urgencyFor(days)), boxShadow: `0 0 0 4px color-mix(in srgb, ${urgencyColor(urgencyFor(days))} 18%, transparent)` } : undefined}
                    className={cn("relative rounded-full", isDue ? "h-2.5 w-2.5" : isToday ? "h-2 w-2 bg-text-primary" : weekStart ? "h-1.5 w-1.5 bg-text-tertiary" : "h-1 w-1 bg-border-strong")}
                    aria-hidden
                  />
                );
              })}
            </div>
            <div className="mt-2 flex justify-between text-[11px] text-text-tertiary">
              <span>Today</span>
              <span className="font-medium text-text-primary">{formatDate(card.dueDate)}</span>
            </div>
          </div>
        </>
      )}
    </Card>
  );
}

// ---------- Row 3 ----------

/** What the agents are handling, so nobody has to: receipts being chased and collected. */
function AtmosIsOnIt() {
  const followUps = useFollowUps();
  const { scope } = usePropertyScope();
  const scoped = followUps.filter((f) => !scope || f.subject.propertyCode === scope);
  const waiting = scoped.filter((f) => f.status === "waiting").sort((a, b) => (b.events.at(-1)?.at ?? "").localeCompare(a.events.at(-1)?.at ?? ""));
  const stats = receiptAgentStats(scoped, TODAY.slice(0, 7));
  return (
    <section aria-label="Atmos is on it" className="mt-4 border-t border-border pt-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-[14px] font-semibold text-text-primary">Atmos is on it</h3>
        <Link href="/agents" className="text-[12px] text-text-secondary hover:text-text-primary">
          Agents
        </Link>
      </div>
      <p className="mt-1 text-[12px] tabular-nums text-text-tertiary">
        {plural(waiting.length, "receipt")} being collected · {stats.collected} collected this month
      </p>
      <ul className="mt-2 flex flex-col">
        {waiting.slice(0, 3).map((f) => (
          <li key={f.subject.id}>
            <Link href={f.subject.kind === "txn" ? `/card/transactions?tab=missing&txn=${f.subject.id}` : `/expenses/${f.subject.id}`} className="-mx-3 flex items-center justify-between gap-3 rounded-[12px] px-3 py-2 hover:bg-bg">
              <span className="min-w-0">
                <span className="block truncate text-[13px] text-text-primary">
                  {f.subject.personName} · {f.subject.merchant}
                </span>
                <AgentStatusLine followUp={f} />
              </span>
              <span className="shrink-0 text-[12px] tabular-nums text-text-tertiary">{money(f.subject.amount)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

const WAITING_ICON: Record<WaitingItem["key"], typeof FileText> = { bills: FileText, vendors: Store, card: CreditCard, drafts: FilePen, failed: AlertTriangle };

export function useWaitingOnYou() {
  const bills = useBills();
  const requests = useVendorRequests();
  const txns = useCardTxns();
  const { scope } = usePropertyScope();
  return useMemo(() => waitingOnYou({ bills, requests, txns, userId: CURRENT_USER_ID, scope, monthStart: MONTH_START }), [bills, requests, txns, scope]);
}

function WaitingOnYou({ loading, className }: { loading: boolean; className?: string }) {
  const items = useWaitingOnYou();
  const total = items.reduce((s, i) => s + i.count, 0);
  return (
    <Card className={cn("flex flex-col", className)}>
      <div className="flex items-center justify-between gap-3">
        <CardTitle>Needs you</CardTitle>
        {total > 0 ? <span className="rounded-full bg-accent-tint px-2.5 py-0.5 text-[12px] font-medium tabular-nums text-accent-ink">{total}</span> : null}
      </div>
      {loading ? (
        <OverviewSkeleton rows={5} />
      ) : total === 0 ? (
        <div className="mt-5 flex flex-1 items-center gap-5">
          <AtmospherePhoto className="h-[150px] w-[120px] shrink-0" />
          <p className="text-[15px] text-text-primary">Nothing is waiting on you</p>
        </div>
      ) : (
        <ul className="mt-3 flex flex-col">
          {items.map((i) => {
            const Icon = WAITING_ICON[i.key];
            const red = i.key === "failed" && i.count > 0;
            return (
              <li key={i.key}>
                <Link href={i.href} className="group -mx-3 flex items-center gap-3 rounded-[14px] px-3 py-2.5 transition-colors duration-[120ms] hover:bg-bg">
                  <Avatar name={i.title} icon={Icon} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-medium text-text-primary">{i.title}</span>
                    <span className="block truncate text-[12px] tabular-nums text-text-tertiary">
                      {i.amount !== null && i.count > 0 ? `${money(i.amount)} · ` : ""}
                      {i.count === 0 ? "None" : plural(i.count, i.key === "vendors" ? "vendor" : i.key === "card" ? "transaction" : i.key === "failed" ? "payment" : "bill")}
                    </span>
                  </span>
                  <span
                    className={cn(
                      "flex h-[22px] min-w-[28px] items-center justify-center rounded-full px-2 text-[12px] font-medium tabular-nums",
                      i.count === 0 ? "bg-surface-2 text-text-tertiary" : red ? "bg-negative-tint text-negative" : "bg-accent-tint text-accent-ink"
                    )}
                  >
                    {i.count}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <AtmosIsOnIt />
    </Card>
  );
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

export function useSinceLastMonday() {
  const all = useBellNotifications(CURRENT_USER_ID);
  const { scope } = usePropertyScope();
  return useMemo(() => {
    const since = lastMonday();
    return all.filter((n) => n.at.slice(0, 10) >= since && (!scope || n.propertyCode === null || n.propertyCode === scope));
  }, [all, scope]);
}

function SinceLastMonday({ loading, className }: { loading: boolean; className?: string }) {
  const items = useSinceLastMonday();
  return (
    <Card className={cn("flex flex-col", className)}>
      <div className="flex items-baseline justify-between gap-3">
        <CardTitle>Since last Monday</CardTitle>
        <span className="text-[13px] tabular-nums text-text-tertiary">{plural(items.length, "event")}</span>
      </div>
      {loading ? (
        <OverviewSkeleton rows={5} />
      ) : (
        <ol className="relative mt-4 flex flex-col">
          {items.slice(0, 6).map((n, i, arr) => (
            <li key={n.id} className="relative flex gap-3 pb-4 last:pb-0">
              {i < arr.length - 1 && <span className="absolute left-[3px] top-3 h-full w-px bg-border" aria-hidden />}
              <span className="relative mt-1.5 h-[7px] w-[7px] shrink-0 rounded-full" style={{ backgroundColor: DOT_FOR_EVENT[n.eventId] ?? ORANGE }} aria-hidden />
              <Link href={n.href} className="min-w-0 flex-1 rounded-md hover:opacity-80">
                <span className="block truncate text-[13px] text-text-primary">{eventById(n.eventId).label.replace(/\s*\{threshold\}/, "")}</span>
                <span className="block truncate text-[12px] text-text-tertiary">
                  {n.fact} · {formatAgo(n.at)}
                </span>
              </Link>
            </li>
          ))}
          {items.length === 0 && <li className="text-[13px] text-text-tertiary">No activity since {formatDate(lastMonday())}.</li>}
        </ol>
      )}
    </Card>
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

function WhereSpendGoes({ rangeKey, loading, className }: { rangeKey: DateRangeKey; loading: boolean; className?: string }) {
  const { range, bySource } = useSpendBySourceInRange(rangeKey);
  const total = bySource.bill + bySource.card + bySource.expense;
  return (
    <Card className={cn("flex flex-col", className)}>
      <CardTitle>Where spend goes</CardTitle>
      <p className="mt-1 text-[13px] text-text-tertiary">
        {range.label} · {compact(total)}
      </p>
      {loading ? (
        <OverviewSkeleton rows={3} chart={14} />
      ) : (
        <SegmentBar
          className="mt-5"
          compact
          ariaLabel={`Spend by source, ${range.label}`}
          segments={[
            { key: "bill", label: "Bills", value: bySource.bill, amount: compact(bySource.bill), color: INK },
            { key: "card", label: "Card", value: bySource.card, amount: compact(bySource.card), color: ORANGE },
            { key: "expense", label: "Expenses", value: bySource.expense, amount: compact(bySource.expense), color: LAVENDER },
          ]}
        />
      )}
    </Card>
  );
}

// ---------- Row 4 ----------

type StripRow = { code: string; name: string; city: string; mtd: number; cpor: number; used: number; limit: number };

function PropertiesStrip({ loading, className }: { loading: boolean; className?: string }) {
  const router = useRouter();
  const s = useSpendInScope();
  const card = useCardBalance();
  const rows: StripRow[] = s.rows.map((r) => {
    const sub = card.byProperty.find((b) => b.owner === r.p.code);
    return { code: r.p.code, name: r.p.name, city: `${r.p.city}, ${r.p.state}`, mtd: r.spendMtd, cpor: r.cpor, used: sub?.used ?? 0, limit: sub?.limit ?? 0 };
  });
  const columns: Column<StripRow>[] = [
    { key: "name", header: "Property", render: (r) => <EntityCell avatarName={r.name} icon={Building2} name={r.name} sub={r.city} />, sortValue: (r) => r.name },
    { key: "mtd", header: "Spend, MTD", align: "right", render: (r) => money(r.mtd), sortValue: (r) => r.mtd },
    { key: "cpor", header: "Cost per occupied room", align: "right", render: (r) => money(r.cpor), sortValue: (r) => r.cpor },
    {
      key: "card",
      header: "Card sub-limit",
      render: (r) => (
        <UsageBar size="sm" used={r.used} limit={r.limit} showLabel className="min-w-[200px] max-w-[260px]" ariaLabel={`${r.name} card sub-limit`} />
      ),
      sortValue: (r) => (r.limit ? r.used / r.limit : 0),
    },
  ];
  return (
    <Card className={cn("p-0", className)}>
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 pb-2 pt-6">
        <div className="flex items-baseline gap-2.5">
          <CardTitle>Properties</CardTitle>
          <span className="text-[13px] tabular-nums text-text-tertiary">
            {plural(rows.length, "property", "properties")} · {compact(rows.reduce((t, r) => t + r.mtd, 0))} MTD
          </span>
        </div>
        <Link href="/properties" className="press inline-flex h-8 items-center gap-1.5 rounded-full bg-surface-2 px-3.5 text-[13px] font-medium text-text-primary hover:bg-[#ebe9e5]">
          All properties
          <ArrowRight size={13} />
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
          <Skeleton className={i === 0 ? "h-[75%] w-40 rounded-[10px]" : "h-3 w-32"} />
        </div>
      ))}
      {rows !== undefined &&
        Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex h-[52px] items-center gap-3">
            <Skeleton className="h-8 w-8 shrink-0" />
            <div className="flex flex-1 flex-col gap-1.5">
              <Skeleton className="h-3 w-2/3" />
              <Skeleton className="h-2.5 w-1/3" />
            </div>
          </div>
        ))}
      {chart !== undefined && (
        <div className="mt-auto" style={{ height: chart }}>
          <Skeleton className="h-full w-full rounded-[14px]" />
        </div>
      )}
    </div>
  );
}

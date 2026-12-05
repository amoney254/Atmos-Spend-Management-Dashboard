"use client";

import Link from "next/link";
import { Repeat, SearchX } from "lucide-react";
import { Card } from "@/components/primitives/card";
import { Button } from "@/components/primitives/button";
import { Input, Select } from "@/components/primitives/input";
import { DataTable, type Column } from "@/components/primitives/table";
import { Avatar } from "@/components/primitives/avatar";
import { Tooltip } from "@/components/primitives/tooltip";
import { EmptyState } from "@/components/primitives/empty-state";
import { PageBody, PageHeader, SectionHeader } from "@/components/shared/page-header";
import { PageTabs } from "@/components/shared/page-tabs";
import { StatRow, StatTile } from "@/components/shared/stat-tile";
import { PropertyScopePill, usePropertyScope } from "@/components/shared/property-scope-pill";
import { useQueryParams } from "@/hooks/use-query-state";
import { useSimulatedLoading } from "@/hooks/use-simulated-loading";
import { formatCurrency, formatDate, money, plural } from "@/lib/format";
import { addDays, startOfWeek, type ISODate } from "@/lib/dates";
import { TODAY } from "@/lib/seed/now";
import { PROPERTIES } from "@/lib/data/properties";
import { fromCents, toCents } from "@/lib/logic/money";
import { CHARGES_PER_YEAR, FREQUENCY_LABEL, occurrencesBetween, runRate } from "@/lib/logic/recurring";
import { useRecurringItems } from "@/lib/stores/recurring-store";
import type { RecurringFrequency, RecurringItem } from "@/lib/types";
import { RecurringFlags, allocationText, glLabel, isUnconfirmed, propertyLabel, shortProperty, sourceLabel } from "./recurring-bits";
import { RecurringDrawer } from "./recurring-drawer";

type Tab = "all" | "virtual" | "physical" | "stipends" | "price-changes" | "detected";
const TABS: Tab[] = ["all", "virtual", "physical", "stipends", "price-changes", "detected"];
const LABEL: Record<Tab, string> = { all: "All", virtual: "Virtual cards", physical: "Physical cards", stipends: "Stipends", "price-changes": "Price changes", detected: "Detected" };
const FREQUENCIES: RecurringFrequency[] = ["weekly", "monthly", "quarterly", "annual"];
const STATUSES = ["active", "paused", "ended"] as const;
const PRICE_CHANGE_WINDOW_START = addDays(TODAY, -90);
const NEXT_30_END = addDays(TODAY, 30);

export function inRecurringTab(i: RecurringItem, t: Tab): boolean {
  switch (t) {
    case "all":
      return true;
    case "virtual":
      return i.source === "virtual-card";
    case "physical":
      return i.source === "physical-card";
    case "stipends":
      return i.source === "stipend";
    case "price-changes":
      return !!i.priceChange;
    case "detected":
      return isUnconfirmed(i);
  }
}

const touches = (i: RecurringItem, code: string) => i.propertyCode === code || !!i.allocation?.splits.some((s) => s.propertyCode === code);
const sumCents = (values: number[]) => fromCents(values.reduce((s, v) => s + toCents(v), 0));

/** Expected charges in the next 30 days, one row per occurrence. */
function upcoming(items: RecurringItem[]): { date: ISODate; item: RecurringItem }[] {
  return items.flatMap((item) => occurrencesBetween(item, TODAY, NEXT_30_END).map((date) => ({ date, item }))).sort((a, b) => a.date.localeCompare(b.date) || a.item.name.localeCompare(b.item.name));
}

export function RecurringView() {
  const loading = useSimulatedLoading();
  const all = useRecurringItems();
  const { scope } = usePropertyScope();
  const { get, set } = useQueryParams();
  const tab = (TABS as string[]).includes(get("tab") ?? "") ? (get("tab") as Tab) : "all";
  const q = get("q") ?? "";
  const prop = get("prop") ?? "";
  const freq = get("freq") ?? "";
  const gl = get("gl") ?? "";
  const status = get("status") ?? "";
  const openId = get("item");

  const scoped = all.filter((i) => !scope || touches(i, scope));
  const filtered = scoped.filter(
    (i) =>
      (!q || `${i.name} ${sourceLabel(i)} ${glLabel(i.glAccount)}`.toLowerCase().includes(q.toLowerCase())) &&
      (!prop || touches(i, prop)) &&
      (!freq || i.frequency === freq) &&
      (!gl || i.glAccount === gl) &&
      (!status || i.status === status)
  );
  const rows = filtered.filter((i) => inRecurringTab(i, tab));

  const active = scoped.filter((i) => i.status === "active");
  const month = TODAY.slice(0, 7);
  const monthSpend = sumCents(scoped.flatMap((i) => i.chargesLast12Months.filter((c) => c.date.startsWith(month) && c.date <= TODAY && c.status !== "declined").map((c) => c.amount)));
  const next = upcoming(scoped);
  const next30 = sumCents(next.map((n) => n.item.nextExpected.amount));
  const priceChanges = scoped.filter((i) => i.priceChange && i.priceChange.date >= PRICE_CHANGE_WINDOW_START);
  const priceDelta = sumCents(priceChanges.map((i) => (i.priceChange!.to - i.priceChange!.from) * CHARGES_PER_YEAR[i.frequency]));
  const missed = scoped.filter((i) => i.missedCharge);
  const glOptions = [...new Set(all.map((i) => i.glAccount))].sort();
  const openItem = all.find((i) => i.id === openId) ?? null;
  const anyFilter = !!(q || prop || freq || gl || status);

  const columns: Column<RecurringItem>[] = [
    {
      key: "merchant",
      header: "Merchant",
      render: (i) => (
        <span className="flex min-w-[12.5rem] items-center gap-2.5">
          <Avatar name={i.name} size="md" />
          <span className="flex min-w-0 flex-col">
            <span className="text-text-primary">{i.name}</span>
            <span className="whitespace-nowrap text-[max(11px,0.75rem)] text-text-tertiary">{glLabel(i.glAccount)}</span>
          </span>
        </span>
      ),
      sortValue: (i) => i.name,
    },
    { key: "source", header: "Source", render: (i) => <span className="whitespace-nowrap">{sourceLabel(i)}</span>, sortValue: (i) => sourceLabel(i) },
    {
      key: "property",
      header: "Property",
      render: (i) =>
        i.allocation ? (
          <Tooltip label={allocationText(i)} title={i.allocation.label}>
            <span className="whitespace-nowrap underline decoration-dotted underline-offset-2">{propertyLabel(i)}</span>
          </Tooltip>
        ) : (
          <span className="whitespace-nowrap">{propertyLabel(i)}</span>
        ),
      sortValue: (i) => propertyLabel(i),
    },
    { key: "frequency", header: "Frequency", render: (i) => FREQUENCY_LABEL[i.frequency], sortValue: (i) => CHARGES_PER_YEAR[i.frequency] },
    {
      key: "typical",
      header: "Typical amount",
      align: "right",
      render: (i) =>
        i.amountType === "variable" ? (
          <span className="flex flex-col items-end">
            <span>Variable</span>
            {i.amountRange && <span className="whitespace-nowrap text-[max(11px,0.75rem)] text-text-tertiary">{money(i.amountRange.low)}–{money(i.amountRange.high)}</span>}
          </span>
        ) : (
          <span className="tabular-nums">{money(i.typicalAmount)}</span>
        ),
      sortValue: (i) => i.typicalAmount,
    },
    {
      key: "last",
      header: "Last charge",
      render: (i) => (
        <span className="flex flex-col whitespace-nowrap">
          <span>{formatDate(i.lastCharge.date)}</span>
          <span className="text-[max(11px,0.75rem)] tabular-nums text-text-tertiary">{money(i.lastCharge.amount)}</span>
        </span>
      ),
      sortValue: (i) => i.lastCharge.date,
    },
    {
      key: "next",
      header: "Next expected",
      render: (i) =>
        i.status === "ended" ? (
          <span className="whitespace-nowrap text-text-tertiary">Ended{i.endedOn ? ` ${formatDate(i.endedOn)}` : ""}</span>
        ) : i.missedCharge ? (
          <span className="whitespace-nowrap text-warning">Missed · expected {formatDate(i.missedCharge.expectedDate)}</span>
        ) : (
          <span className="flex flex-col whitespace-nowrap">
            <span>{formatDate(i.nextExpected.date)}</span>
            <span className="text-[max(11px,0.75rem)] tabular-nums text-text-tertiary">{money(i.nextExpected.amount)}</span>
          </span>
        ),
      sortValue: (i) => (i.status === "ended" ? "9999" : i.missedCharge ? i.missedCharge.expectedDate : i.nextExpected.date),
    },
    { key: "total", header: "12-month total", align: "right", render: (i) => <span className="tabular-nums">{money(i.total12Months)}</span>, sortValue: (i) => i.total12Months },
    { key: "flags", header: "Flags", render: (i) => <RecurringFlags item={i} /> },
  ];

  const weeks = new Map<ISODate, { date: ISODate; item: RecurringItem }[]>();
  for (const n of next) weeks.set(startOfWeek(n.date), [...(weeks.get(startOfWeek(n.date)) ?? []), n]);

  return (
    <PageBody>
      <PageHeader
        title="Recurring"
        subtitle={
          <>
            Subscriptions, recurring card charges and stipends.
            <span className="mt-1 block text-[0.8125rem] text-text-tertiary">
              Recurring vendor invoices are in{" "}
              <Link href="/billpay/recurring" className="text-text-secondary underline underline-offset-2 hover:text-text-primary">
                BillPay › Recurring Invoices
              </Link>
              .
            </span>
          </>
        }
        right={<PropertyScopePill />}
      />
      <StatRow>
        <StatTile label="Recurring spend this month" definition="Charges from recurring items posted October 1 to today, including stipends paid by ACH. Declined charges are not included." value={formatCurrency(monthSpend, { cents: true })} caption={`Next 30 days ${formatCurrency(next30, { cents: true })} expected`} />
        <StatTile label="Annual run rate" definition="For each active item, its typical amount times its charges a year: weekly × 52, monthly × 12, quarterly × 4, annual × 1." value={formatCurrency(runRate(scoped), { compact: true })} caption={`${active.length} active ${active.length === 1 ? "item" : "items"}`} />
        <StatTile label="Price changes, 90 days" definition="Fixed-amount items whose latest charge differs from the one before it by more than 5%, in the last 90 days." value={String(priceChanges.length)} caption={priceChanges.length ? `${priceDelta >= 0 ? "+" : "−"}${formatCurrency(Math.abs(priceDelta))} a year` : "No changes"} />
        <StatTile label="Missed charges" definition="Fixed-frequency items with no charge within 5 days after the expected date." value={String(missed.length)} caption={missed.length ? missed.map((i) => `${i.name} · expected ${formatDate(i.missedCharge!.expectedDate)}`).join(", ") : "None"} />
      </StatRow>
      <PageTabs tabs={TABS.map((t) => ({ id: t, label: LABEL[t], count: filtered.filter((i) => inRecurringTab(i, t)).length }))} active={tab} onChange={(t) => set({ tab: t === "all" ? null : t, page: null })} />
      <div className="flex flex-wrap items-center gap-3">
        <Input aria-label="Search recurring items" placeholder="Search merchant, card or GL" className="w-64" value={q} onChange={(e) => set({ q: e.target.value || null, page: null })} />
        <Select aria-label="Property" value={prop} onChange={(e) => set({ prop: e.target.value || null, page: null })}>
          <option value="">All properties</option>
          <option value="GROUP">Group</option>
          {PROPERTIES.map((p) => (
            <option key={p.code} value={p.code}>{p.name}</option>
          ))}
        </Select>
        <Select aria-label="Frequency" value={freq} onChange={(e) => set({ freq: e.target.value || null, page: null })}>
          <option value="">All frequencies</option>
          {FREQUENCIES.map((f) => (
            <option key={f} value={f}>{FREQUENCY_LABEL[f]}</option>
          ))}
        </Select>
        <Select aria-label="GL account" value={gl} onChange={(e) => set({ gl: e.target.value || null, page: null })}>
          <option value="">All GL accounts</option>
          {glOptions.map((g) => (
            <option key={g} value={g}>{glLabel(g)}</option>
          ))}
        </Select>
        <Select aria-label="Status" value={status} onChange={(e) => set({ status: e.target.value || null, page: null })}>
          <option value="">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>
          ))}
        </Select>
      </div>
      <Card className="p-0">
        <SectionHeader title={LABEL[tab]} description={`${plural(rows.length, "item")} · ${money(sumCents(rows.map((i) => i.total12Months)))} in the last 12 months`} />
        <div className="mt-4">
          <DataTable
            ariaLabel="Recurring items"
            columns={columns}
            data={rows}
            rowKey={(i) => i.id}
            loading={loading}
            pageSize={25}
            initialSortKey="next"
            initialSortDir="asc"
            page={Number(get("page") ?? "1") || 1}
            onPageChange={(p) => set({ page: p === 1 ? null : p })}
            onRowClick={(i) => set({ item: i.id })}
            emptyContent={
              <EmptyState
                bare
                icon={anyFilter ? SearchX : Repeat}
                title={anyFilter ? "No recurring items match these filters" : `No items in ${LABEL[tab].toLowerCase()}`}
                action={anyFilter ? <Button size="sm" onClick={() => set({ q: null, prop: null, freq: null, gl: null, status: null })}>Clear filters</Button> : undefined}
              />
            }
          />
        </div>
      </Card>
      <Card className="p-0" data-testid="upcoming">
        <SectionHeader title="Upcoming, next 30 days" description={`${plural(next.length, "expected charge")} · ${money(next30)}`} />
        <div className="mt-2 flex flex-col">
          {[...weeks].map(([week, list]) => (
            <section key={week} className="border-t border-border px-5 py-3" aria-label={`Week of ${formatDate(week)}`}>
              <div className="flex items-baseline justify-between">
                <h3 className="text-[0.8125rem] font-normal text-text-tertiary">Week of {formatDate(week)}</h3>
                <span className="text-[max(11px,0.75rem)] tabular-nums text-text-secondary" data-testid="week-total">{money(sumCents(list.map((n) => n.item.nextExpected.amount)))}</span>
              </div>
              <ul className="mt-2 flex flex-col gap-1.5 text-[0.8125rem]">
                {list.map((n) => (
                  <li key={`${n.item.id}-${n.date}`}>
                    <button type="button" onClick={() => set({ item: n.item.id })} className="grid w-full grid-cols-[4rem_minmax(0,2fr)_minmax(0,1.4fr)_6rem_minmax(0,1.6fr)] items-center gap-3 rounded-md py-1 text-left hover:bg-surface-2">
                      <span className="tabular-nums text-text-secondary">{formatDate(n.date)}</span>
                      <span className="truncate text-text-primary">{n.item.name}</span>
                      <span className="truncate text-text-secondary">{n.item.allocation ? n.item.allocation.label : shortProperty(n.item.propertyCode ?? "GROUP")}</span>
                      <span className="text-right tabular-nums">{money(n.item.nextExpected.amount)}</span>
                      <span className="truncate text-[max(11px,0.75rem)] text-text-tertiary">{sourceLabel(n.item)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </Card>
      <RecurringDrawer item={openItem} onClose={() => set({ item: null })} />
    </PageBody>
  );
}

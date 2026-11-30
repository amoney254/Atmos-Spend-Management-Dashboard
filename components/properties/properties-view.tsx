"use client";

import { useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SearchX } from "lucide-react";
import { useCardBalance } from "@/lib/stores/derived";
import { Card } from "@/components/primitives/card";
import { Button } from "@/components/primitives/button";
import { DataTable, type Column } from "@/components/primitives/table";
import { Select, SearchInput } from "@/components/primitives/input";
import { FilterChip } from "@/components/primitives/filter-chip";
import { Pill } from "@/components/primitives/pill";
import { Tooltip } from "@/components/primitives/tooltip";
import { EmptyState } from "@/components/primitives/empty-state";
import { DeltaLine, deltaToneForSign } from "@/components/primitives/delta";
import { TrendSparkline } from "@/components/primitives/trend-sparkline";
import { PageBody, PageHeader } from "@/components/shared/page-header";
import { StatRow, StatTile } from "@/components/shared/stat-tile";
import { useQueryParams } from "@/hooks/use-query-state";
import { cn } from "@/lib/utils";
import { formatCurrency, formatSignedPercent } from "@/lib/format";
import { PROPERTIES } from "@/lib/data/properties";
import { useVisibleProperties } from "@/components/data/viewer-context";
import { attentionBreakdown, attentionTab, type AttentionItem, type PaceSeries, type SpendSeries } from "@/lib/data/property-spend";
import { totalOf, usePropertyRows, type PropertyRow } from "./use-property-data";

export const PROPERTY_COLUMN_INFO = {
  property: "Hotel name, property code and brand.",
  location: "City and state of the property.",
  spark: {
    mtd: "Operating spend so far in October, day by day: invoices, card and expenses combined, excluding capital expenditures. The dotted line is September over the same days. Green is below September's pace; red is above it. Switch to 12 mo for the monthly trend.",
    "12mo": "Monthly operating spend for the last 12 months: invoices, card and expenses combined, excluding capital expenditures. October is projected from spend to date and drawn dashed. Green is below this property's trend; red is above it. Switch to MTD for October day by day.",
  },
  cpor: "September operating spend divided by September occupied room nights, from Sage Intacct statistical accounts, compared with this property's budget. September is the last closed month.",
  attention: "Invoices waiting for approval or with a flag or missing item, plus card transactions and expenses outside policy or missing information.",
  current: "Operating spend so far in October — invoices, card and expenses combined, excluding capital expenditures. Compared with September at the same day of the month.",
};

const STATES = [...new Set(PROPERTIES.map((p) => p.state))].sort();
const BRANDS = [...new Set(PROPERTIES.map((p) => p.brand))];

export function SpendSparkline({ series, label }: { series: SpendSeries; label: string }) {
  return (
    <TrendSparkline
      data={series.values}
      width={96}
      height={26}
      label={label}
      betterWhen="lower"
      projectedLast
      periodLabel="over 12 months"
      valueFormatter={(v) => formatCurrency(v)}
      rows={[
        { label: "October to date", value: formatCurrency(series.mtd) },
        { label: "October projected", value: formatCurrency(series.projected) },
      ]}
    />
  );
}

export type SpendView = "mtd" | "12mo";
export const SPEND_VIEWS: SpendView[] = ["mtd", "12mo"];
const SPEND_VIEW_LABEL: Record<SpendView, string> = { mtd: "MTD", "12mo": "12 mo" };

/** MTD | 12 mo: a radio group in the column header. Arrow keys switch; it never sorts. */
export function SpendViewToggle({ view, onChange }: { view: SpendView; onChange: (v: SpendView) => void }) {
  return (
    <span
      role="radiogroup"
      aria-label="Spend view"
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {
          e.preventDefault();
          const next = view === "mtd" ? "12mo" : "mtd";
          onChange(next);
          (e.currentTarget.querySelector(`[data-view="${next}"]`) as HTMLElement | null)?.focus();
        }
      }}
      className="inline-flex h-6 items-center rounded-full border border-border-strong p-0.5 normal-case tracking-normal"
    >
      {SPEND_VIEWS.map((v) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={view === v}
          tabIndex={view === v ? 0 : -1}
          data-view={v}
          onClick={() => onChange(v)}
          className={cn("h-5 rounded-full px-2 text-[max(11px,0.6875rem)] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30", view === v ? "bg-text-primary text-white" : "text-text-tertiary hover:text-text-secondary")}
        >
          {SPEND_VIEW_LABEL[v]}
        </button>
      ))}
    </span>
  );
}

export function PaceSparkline({ pace, label }: { pace: PaceSeries; label: string }) {
  return (
    <TrendSparkline
      data={pace.oct}
      reference={pace.sep}
      mode="pace"
      referenceLabel="September pace"
      width={96}
      height={26}
      label={label}
      betterWhen="lower"
      valueFormatter={(v) => formatCurrency(v)}
      rows={[
        { label: "Oct 1–19", value: formatCurrency(pace.octToDate) },
        { label: "Sep 1–19", value: formatCurrency(pace.sepToDate) },
      ]}
    />
  );
}

/** The sparkline cell: a button that switches the whole column between views. */
export function SpendCell({ view, onSwitch, series, pace, label }: { view: SpendView; onSwitch: () => void; series: SpendSeries; pace: PaceSeries; label: string }) {
  return (
    <button
      type="button"
      aria-label={view === "mtd" ? "Show 12-month spend" : "Show month-to-date spend"}
      data-testid="spend-spark"
      data-view={view}
      onClick={(e) => {
        e.stopPropagation();
        onSwitch();
      }}
      onKeyDown={(e) => e.stopPropagation()}
      className="rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30"
    >
      <span key={view} className="block animate-spark-fade">
        {view === "mtd" ? <PaceSparkline pace={pace} label={label} /> : <SpendSparkline series={series} label={label} />}
      </span>
    </button>
  );
}

export function CporCell({ cpor, budget, pct }: { cpor: number; budget: number; pct: number }) {
  return (
    <span className="block whitespace-nowrap">
      <span className="block text-[0.8125rem] tabular-nums text-text-primary">{formatCurrency(cpor, { cents: true })}</span>
      <span className={cn("block text-[max(11px,0.75rem)] tabular-nums", pct > 0 ? "text-accent-ink" : "text-text-tertiary")}>
        {formatSignedPercent(pct)} vs {formatCurrency(budget, { cents: true })} budget
      </span>
    </span>
  );
}

export function AttentionPill({ items, href }: { items: AttentionItem[]; href?: string }) {
  const router = useRouter();
  if (items.length === 0) return <span className="text-[0.8125rem] text-text-tertiary">None</span>;
  const pill = <Pill tone="warning">{items.length} open</Pill>;
  return (
    <Tooltip title="Needs attention" label={attentionBreakdown(items)}>
      {href ? (
        <button
          type="button"
          data-testid="attention-pill"
          onClick={(e) => {
            e.stopPropagation();
            router.push(href);
          }}
          className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30"
        >
          {pill}
        </button>
      ) : (
        pill
      )}
    </Tooltip>
  );
}

function CurrentCell({ amount, pct }: { amount: number; pct: number }) {
  return (
    <span className="block whitespace-nowrap text-right">
      <span className="block text-[0.8125rem] tabular-nums text-text-primary">{formatCurrency(amount)}</span>
      <DeltaLine value={pct} tone={deltaToneForSign(pct, true)} title="Lower than September is better">
        {formatSignedPercent(pct)} vs Sep
      </DeltaLine>
    </span>
  );
}

export function PropertiesView() {
  const router = useRouter();
  const { rows, group } = usePropertyRows();
  const { get, set } = useQueryParams();
  const q = get("q") ?? "";
  const state = get("state") ?? "";
  const brand = get("brand") ?? "";
  const view: SpendView = get("spend") === "12mo" ? "12mo" : "mtd";
  const setView = (v: SpendView) => set({ spend: v === "mtd" ? null : v });
  const toggleView = () => setView(view === "mtd" ? "12mo" : "mtd");
  const visible = useVisibleProperties();
  const filtered = useMemo(
    () =>
      rows.filter((r) => {
        if (!visible.some((p) => p.code === r.p.code)) return false;
        if (state && r.p.state !== state) return false;
        if (brand && r.p.brand !== brand) return false;
        if (q && !`${r.p.name} ${r.p.code} ${r.p.city}`.toLowerCase().includes(q.trim().toLowerCase())) return false;
        return true;
      }),
    [rows, q, state, brand, visible]
  );
  const filtersActive = !!(q || state || brand);
  const total = totalOf(filtered, group);
  const clearAll = () => set({ q: null, state: null, brand: null });

  const columns: Column<PropertyRow>[] = [
    {
      key: "property",
      header: "Property",
      info: PROPERTY_COLUMN_INFO.property,
      render: (r) => (
        <span className="block min-w-[11.875rem]">
          <Link href={`/properties/${r.p.code}`} onClick={(e) => e.stopPropagation()} className="block rounded text-[0.8125rem] text-text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30">
            {r.p.name}
          </Link>
          <span className="block text-[max(11px,0.75rem)] text-text-tertiary">
            {r.p.code} · {r.p.brand}
          </span>
        </span>
      ),
      sortValue: (r) => r.p.name,
    },
    { key: "location", header: "Location", info: PROPERTY_COLUMN_INFO.location, render: (r) => <span className="whitespace-nowrap text-[0.8125rem] text-text-secondary">{r.p.city}, {r.p.state}</span>, sortValue: (r) => `${r.p.state} ${r.p.city}` },
    {
      key: "spark",
      header: "Spend",
      info: PROPERTY_COLUMN_INFO.spark[view],
      headerExtra: <SpendViewToggle view={view} onChange={setView} />,
      render: (r) => <SpendCell view={view} onSwitch={toggleView} series={r.series} pace={r.pace} label={r.p.name} />,
      sortValue: (r) => (view === "mtd" ? r.pace.vsPacePct : r.series.vsTrendPct),
    },
    { key: "cpor", header: "Cost per occupied room", info: PROPERTY_COLUMN_INFO.cpor, render: (r) => <CporCell cpor={r.cpor} budget={r.budget} pct={r.vsBudgetPct} />, sortValue: (r) => r.cpor },
    { key: "attention", header: "Needs attention", info: PROPERTY_COLUMN_INFO.attention, render: (r) => <AttentionPill items={r.attention} href={`/properties/${r.p.code}?tab=${attentionTab(r.attention)}`} />, sortValue: (r) => r.attention.length },
    { key: "current", header: "Current", align: "right", info: PROPERTY_COLUMN_INFO.current, render: (r) => <CurrentCell amount={r.spendMtd} pct={r.vsPriorPct} />, sortValue: (r) => r.spendMtd },
  ];

  const footer = {
    property: (
      <span className="block" data-testid="total-label">
        {filtersActive ? `Total · ${filtered.length} properties` : `Portfolio · ${filtered.length} properties`}
        <span className="block text-[max(11px,0.75rem)] font-normal text-text-tertiary">Includes Group-only costs</span>
      </span>
    ),
    spark: <SpendCell view={view} onSwitch={toggleView} series={total.series} pace={total.pace} label={filtersActive ? "Total" : "Portfolio"} />,
    cpor: <CporCell cpor={total.cpor} budget={total.budget} pct={total.vsBudgetPct} />,
    attention: total.attention ? <span className="tabular-nums">{total.attention} open</span> : <span className="text-text-tertiary">None</span>,
    current: <CurrentCell amount={total.spendMtd} pct={total.vsPriorPct} />,
  };

  return (
    <PageBody>
      <PageHeader title="Properties" subtitle={`${filtered.length} of ${visible.length} properties · Spend across invoices, card and expenses.`} />
      <div className="filter-bar">
        <SearchInput aria-label="Search properties" value={q} onChange={(e) => set({ q: e.target.value || null })} placeholder="Search property, code or city…" />
        <Select aria-label="State" value={state} onChange={(e) => set({ state: e.target.value || null })}>
          <option value="">All states</option>
          {STATES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </Select>
        <Select aria-label="Brand" value={brand} onChange={(e) => set({ brand: e.target.value || null })}>
          <option value="">All brands</option>
          {BRANDS.map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
        </Select>
        {q && <FilterChip label={`Search: ${q}`} onRemove={() => set({ q: null })} />}
        {state && <FilterChip label={`State: ${state}`} onRemove={() => set({ state: null })} />}
        {brand && <FilterChip label={`Brand: ${brand}`} onRemove={() => set({ brand: null })} />}
      </div>
      {filtered.length > 0 && <PropertySummary rows={filtered} total={total} label={filtersActive ? "Total" : "Portfolio"} />}
      <Card className="p-0">
        <DataTable
          ariaLabel="Properties"
          columns={columns}
          data={filtered}
          rowKey={(r) => r.p.code}
          initialSortKey="current"
          initialSortDir="desc"
          onRowClick={(r) => router.push(`/properties/${r.p.code}`)}
          footer={filtered.length ? footer : undefined}
          emptyContent={
            <EmptyState
              bare
              icon={SearchX}
              title="No properties match these filters"
              action={
                <Button size="sm" onClick={clearAll}>
                  Clear filters
                </Button>
              }
            />
          }
        />
      </Card>
    </PageBody>
  );
}

/**
 * One summary strip above the table, in place of a card per property (which
 * repeated the table): spend so far, cost per occupied room, card sub-limit
 * use across the properties shown, and what needs attention.
 */
function PropertySummary({ rows, total, label }: { rows: PropertyRow[]; total: ReturnType<typeof totalOf>; label: string }) {
  const card = useCardBalance();
  const subs = rows.map((r) => card.byProperty.find((b) => b.owner === r.p.code)).filter((b): b is NonNullable<typeof b> => !!b);
  const used = subs.reduce((n, b) => n + b.used, 0);
  const limit = subs.reduce((n, b) => n + b.limit, 0);
  const pct = limit > 0 ? (used / limit) * 100 : 0;
  return (
    <StatRow>
      <StatTile primary label={`${label} spend, MTD`} value={formatCurrency(total.spendMtd)} caption={`${formatSignedPercent(total.vsPriorPct)} vs Sep at the same day`} />
      <StatTile label="Cost per occupied room, Sep" value={formatCurrency(total.cpor, { cents: true })} caption={`${formatSignedPercent(total.vsBudgetPct)} vs ${formatCurrency(total.budget, { cents: true })} budget`} />
      <StatTile label="Card sub-limits used" value={formatCurrency(used)} caption={`of ${formatCurrency(limit)} · ${Math.round(pct)}%`} />
      <StatTile label="Needs attention" value={String(total.attention)} caption={total.attention ? `open items across ${rows.filter((r) => r.attention.length).length} properties` : "Nothing open"} />
    </StatRow>
  );
}

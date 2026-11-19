"use client";

import { useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Building2, SearchX } from "lucide-react";
import { Avatar } from "@/components/primitives/avatar";
import { Figure } from "@/components/primitives/figure";
import { TickMeter } from "@/components/charts/grammar";
import { useCardBalance } from "@/lib/stores/derived";
import { Card } from "@/components/primitives/card";
import { Button } from "@/components/primitives/button";
import { DataTable, type Column } from "@/components/primitives/table";
import { Input, Select } from "@/components/primitives/input";
import { FilterChip } from "@/components/primitives/filter-chip";
import { Pill } from "@/components/primitives/pill";
import { Tooltip } from "@/components/primitives/tooltip";
import { EmptyState } from "@/components/primitives/empty-state";
import { DeltaLine, deltaToneForSign } from "@/components/primitives/delta";
import { TrendSparkline } from "@/components/primitives/trend-sparkline";
import { PageBody, PageHeader } from "@/components/shared/page-header";
import { useQueryParams } from "@/hooks/use-query-state";
import { cn } from "@/lib/utils";
import { formatCurrency, formatSignedPercent, money } from "@/lib/format";
import { PROPERTIES } from "@/lib/data/properties";
import { attentionBreakdown, attentionTab, type AttentionItem, type PaceSeries, type SpendSeries } from "@/lib/data/property-spend";
import { totalOf, usePropertyRows, type PropertyRow } from "./use-property-data";

export const PROPERTY_COLUMN_INFO = {
  property: "Hotel name, property code and brand.",
  location: "City and state of the property.",
  spark: {
    mtd: "Operating spend so far in October, day by day: bills, card and expenses combined, excluding capital expenditures. The dotted line is September over the same days. Green is below September's pace; red is above it. Switch to 12 mo for the monthly trend.",
    "12mo": "Monthly operating spend for the last 12 months: bills, card and expenses combined, excluding capital expenditures. October is projected from spend to date and drawn dashed. Green is below this property's trend; red is above it. Switch to MTD for October day by day.",
  },
  cpor: "October-to-date operating spend divided by occupied room nights from the PMS, compared with this property's budget.",
  attention: "Bills waiting for approval or with a flag or missing item, plus card transactions and expenses outside policy or missing information.",
  current: "Operating spend so far in October — bills, card and expenses combined, excluding capital expenditures. Compared with September at the same day of the month.",
};

const STATES = [...new Set(PROPERTIES.map((p) => p.state))].sort();
const BRANDS = [...new Set(PROPERTIES.map((p) => p.brand))];
const PMS = [...new Set(PROPERTIES.map((p) => p.pms))];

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
          className={cn("h-5 rounded-full px-2 text-[11px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30", view === v ? "bg-text-primary text-white" : "text-text-tertiary hover:text-text-secondary")}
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
      <span className="block text-[13px] tabular-nums text-text-primary">{formatCurrency(cpor, { cents: true })}</span>
      <span className={cn("block text-[12px] tabular-nums", pct > 0 ? "text-accent-ink" : "text-text-tertiary")}>
        {formatSignedPercent(pct)} vs {formatCurrency(budget, { cents: true })} budget
      </span>
    </span>
  );
}

export function AttentionPill({ items, href }: { items: AttentionItem[]; href?: string }) {
  const router = useRouter();
  if (items.length === 0) return <span className="text-[13px] text-text-tertiary">None</span>;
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
      <span className="block text-[13px] tabular-nums text-text-primary">{formatCurrency(amount)}</span>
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
  const pms = get("pms") ?? "";
  const view: SpendView = get("spend") === "12mo" ? "12mo" : "mtd";
  const setView = (v: SpendView) => set({ spend: v === "mtd" ? null : v });
  const toggleView = () => setView(view === "mtd" ? "12mo" : "mtd");
  const filtered = useMemo(
    () =>
      rows.filter((r) => {
        if (state && r.p.state !== state) return false;
        if (brand && r.p.brand !== brand) return false;
        if (pms && r.p.pms !== pms) return false;
        if (q && !`${r.p.name} ${r.p.code} ${r.p.city}`.toLowerCase().includes(q.trim().toLowerCase())) return false;
        return true;
      }),
    [rows, q, state, brand, pms]
  );
  const filtersActive = !!(q || state || brand || pms);
  const total = totalOf(filtered, group);
  const clearAll = () => set({ q: null, state: null, brand: null, pms: null });

  const columns: Column<PropertyRow>[] = [
    {
      key: "property",
      header: "Property",
      info: PROPERTY_COLUMN_INFO.property,
      render: (r) => (
        <span className="block min-w-[190px]">
          <Link href={`/properties/${r.p.code}`} onClick={(e) => e.stopPropagation()} className="block rounded text-[13px] text-text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30">
            {r.p.name}
          </Link>
          <span className="block text-[12px] text-text-tertiary">
            {r.p.code} · {r.p.brand}
          </span>
        </span>
      ),
      sortValue: (r) => r.p.name,
    },
    { key: "location", header: "Location", info: PROPERTY_COLUMN_INFO.location, render: (r) => <span className="whitespace-nowrap text-[13px] text-text-secondary">{r.p.city}, {r.p.state}</span>, sortValue: (r) => `${r.p.state} ${r.p.city}` },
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
        <span className="block text-[12px] font-normal text-text-tertiary">Includes Group-only costs</span>
      </span>
    ),
    spark: <SpendCell view={view} onSwitch={toggleView} series={total.series} pace={total.pace} label={filtersActive ? "Total" : "Portfolio"} />,
    cpor: <CporCell cpor={total.cpor} budget={total.budget} pct={total.vsBudgetPct} />,
    attention: total.attention ? <span className="tabular-nums">{total.attention} open</span> : <span className="text-text-tertiary">None</span>,
    current: <CurrentCell amount={total.spendMtd} pct={total.vsPriorPct} />,
  };

  return (
    <PageBody>
      <PageHeader title="Properties" subtitle={`${filtered.length} of ${PROPERTIES.length} properties · Spend across bills, card and expenses.`} />
      <div className="flex flex-wrap items-center gap-3">
        <Input aria-label="Search properties" value={q} onChange={(e) => set({ q: e.target.value || null })} placeholder="Search property, code or city…" className="w-64" />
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
        <Select aria-label="PMS" value={pms} onChange={(e) => set({ pms: e.target.value || null })}>
          <option value="">All PMS</option>
          {PMS.map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
        </Select>
        {q && <FilterChip label={`Search: ${q}`} onRemove={() => set({ q: null })} />}
        {state && <FilterChip label={`State: ${state}`} onRemove={() => set({ state: null })} />}
        {brand && <FilterChip label={`Brand: ${brand}`} onRemove={() => set({ brand: null })} />}
        {pms && <FilterChip label={`PMS: ${pms}`} onRemove={() => set({ pms: null })} />}
      </div>
      {filtered.length > 0 && <PropertyCards rows={filtered} />}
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

/** One card per property: avatar, city, month-to-date spend, cost per occupied room and card sub-limit use. */
function PropertyCards({ rows }: { rows: PropertyRow[] }) {
  const card = useCardBalance();
  return (
    <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4" aria-label="Property cards">
      {rows.map((r) => {
        const sub = card.byProperty.find((b) => b.owner === r.p.code);
        return (
          <li key={r.p.code}>
            <Link href={`/properties/${r.p.code}`} className="block h-full rounded-[22px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30">
              <Card interactive className="flex h-full flex-col gap-4">
                <span className="flex items-center gap-3">
                  <Avatar name={r.p.name} icon={Building2} />
                  <span className="min-w-0">
                    <span className="block truncate text-[14px] font-medium text-text-primary">{r.p.name}</span>
                    <span className="block truncate text-[12px] text-text-tertiary">
                      {r.p.city}, {r.p.state} · {r.p.brand}
                    </span>
                  </span>
                </span>
                <span>
                  <span className="block text-[12px] text-text-tertiary">Spend, MTD</span>
                  <Figure value={formatCurrency(r.spendMtd)} size="stat" className="mt-1" />
                </span>
                <span className="flex items-baseline justify-between gap-3 text-[13px]">
                  <span className="text-text-secondary">Cost per occupied room</span>
                  <span className="tabular-nums text-text-primary">{money(r.cpor)}</span>
                </span>
                {sub && (
                  <span className="mt-auto flex items-center justify-between gap-3 border-t border-border pt-3.5">
                    <span className="text-[12px] text-text-tertiary">Card sub-limit</span>
                    <span className="flex items-center gap-2.5">
                      <TickMeter used={sub.used} limit={sub.limit} ariaLabel={`${r.p.name} card sub-limit: ${money(sub.used)} of ${money(sub.limit)}`} />
                      <span className="text-[12px] tabular-nums text-text-tertiary">{Math.round((sub.used / sub.limit) * 100)}%</span>
                    </span>
                  </span>
                )}
              </Card>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

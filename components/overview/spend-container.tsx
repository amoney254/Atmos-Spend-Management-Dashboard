"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { Card, CardTitle } from "@/components/primitives/card";
import { Avatar } from "@/components/primitives/avatar";
import { SegmentedControl } from "@/components/primitives/segmented";
import { Legend } from "@/components/charts/grammar";
import { INK, ORANGE, PairedCapsules, StackedCapsules } from "@/components/charts/stacked";
import { useQueryParams, useQueryState } from "@/hooks/use-query-state";
import { useAllSpend } from "./all-spend";
import { SEASON_COLOR, SEASON_LABEL, dailySeries, monthlySeries, rankVendors, sameMonthLastYear, seasonsFor, splitTotals, vendorSeries, weeklySeries, type SpendBucket } from "@/lib/data/all-spend";
import { PROPERTIES, propertyName } from "@/lib/data/properties";
import { formatDate, money } from "@/lib/format";
import { TODAY } from "@/lib/seed/now";
import { SPEND_HISTORY } from "@/lib/seed/spend-history";

const VIEWS = ["day", "week", "month"] as const;
type View = (typeof VIEWS)[number];
const VIEW_LABEL: Record<View, string> = { day: "Day", week: "Week", month: "Month" };
const CURRENT_LABEL: Record<View, string> = { day: "Today", week: "This week", month: "Month to date" };
const LAVENDER_INK = "#5E52A8";
const PAGE_KEY = "atmos.spend-page";
/** Vendor detail (invoices and card charges) starts here; earlier months exist only as totals. */
export const VENDOR_DETAIL_FROM = "2026-08";

const pct = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : "0%");
const monthName = (m: string, opts: Intl.DateTimeFormatOptions = { month: "long", year: "numeric" }) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString("en-US", { ...opts, timeZone: "UTC" });

function readPage(): number {
  try {
    return sessionStorage.getItem(PAGE_KEY) === "1" ? 1 : 0;
  } catch {
    return 0;
  }
}
function writePage(p: number) {
  try {
    sessionStorage.setItem(PAGE_KEY, String(p));
  } catch {
    // Storage blocked: the page still switches, it just isn't remembered.
  }
}

/** "‹ 1–2 of 24 ›" with circular arrows, disabled at the ends. */
function Pager({ offset, total, onChange }: { offset: number; total: number; onChange: (o: number) => void }) {
  const btn = "flex h-7 w-7 items-center justify-center rounded-full bg-surface-1 text-text-primary shadow-[0_0_0_1px_var(--color-border-strong)] disabled:opacity-35 hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30";
  return (
    <div className="flex items-center gap-2 text-[max(11px,0.75rem)] tabular-nums text-text-secondary" data-testid="vendor-pager">
      <button type="button" className={btn} aria-label="Previous two vendors" disabled={offset <= 0} onClick={() => onChange(Math.max(0, offset - 2))}>
        <ChevronLeft size="0.875rem" />
      </button>
      <span aria-live="polite">
        {total === 0 ? "0 of 0" : `${offset + 1}–${Math.min(offset + 2, total)} of ${total}`}
      </span>
      <button type="button" className={btn} aria-label="Next two vendors" disabled={offset + 2 >= total} onClick={() => onChange(offset + 2)}>
        <ChevronRight size="0.875rem" />
      </button>
    </div>
  );
}

/**
 * The Overview's spend container, two pages under one Day / Week / Month
 * control: All spend (invoices and card, stacked) and Top vendors (ranked
 * across card and invoices, two at a time). Switch with the dots, the arrow,
 * ←/→ when focused, or a horizontal trackpad swipe.
 */
export function SpendContainer({ className }: { className?: string }) {
  const router = useRouter();
  const { scoped, scope } = useAllSpend();
  const { get, set } = useQueryParams();
  const [view, setView] = useQueryState<View>("spend", "day", VIEWS);
  const [page, setPageState] = useState(0);
  const [offset, setOffset] = useState(0);
  const wheel = useRef({ dx: 0, at: 0 });

  // The open page is remembered for the session; ?spend-page=2&vendor=… (from the Top vendor insight) wins.
  useEffect(() => {
    const fromUrl = get("spend-page");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time sync from the URL and session storage
    setPageState(fromUrl === "2" ? 1 : fromUrl === "1" ? 0 : readPage());
  }, [get]);

  const setPage = (p: number) => {
    setPageState(p);
    writePage(p);
    if (get("spend-page")) set({ "spend-page": null, vendor: null });
  };

  // Page 1: all spend by period.
  const props = useMemo(() => (scope ? PROPERTIES.filter((p) => p.code === scope) : PROPERTIES), [scope]);
  const seasons = useMemo(() => seasonsFor(props), [props]);
  const buckets: SpendBucket[] = useMemo(() => (view === "day" ? dailySeries(scoped, TODAY) : view === "week" ? weeklySeries(scoped, TODAY) : monthlySeries(SPEND_HISTORY, scoped, scope, TODAY)), [view, scoped, scope]);
  const sums = buckets.reduce((s, b) => ({ total: s.total + b.total, invoices: s.invoices + b.invoices, card: s.card + b.card }), { total: 0, invoices: 0, card: 0 });
  const seasonOf = (b: SpendBucket) => (view === "month" ? (seasons[b.key] ? { ...seasons[b.key], fromLastYear: false } : seasons[sameMonthLastYear(b.key)] ? { ...seasons[sameMonthLastYear(b.key)], fromLastYear: true } : null) : null);
  const rangeText = view === "month" ? `${monthName(buckets[0].key, { month: "short", year: "numeric" })} – ${formatDate(TODAY)}` : `${formatDate(buckets[0].start)} – ${formatDate(TODAY)}`;

  // Page 2: vendors ranked over the same range (from Aug 2026 in Month view, where vendor detail starts).
  const vendorBuckets = useMemo(() => (view === "month" ? buckets.filter((b) => b.key >= VENDOR_DETAIL_FROM) : buckets), [view, buckets]);
  const vendorFrom = vendorBuckets[0]?.start ?? TODAY;
  const ranked = useMemo(() => rankVendors(scoped.filter((r) => r.date >= vendorFrom && r.date <= TODAY)), [scoped, vendorFrom]);
  const allInRange = splitTotals(scoped.filter((r) => r.date >= vendorFrom && r.date <= TODAY)).total;

  // Range or scope changes re-rank and reset to 1–2; the Top vendor link jumps to its vendor.
  const vendorParam = get("vendor");
  useEffect(() => {
    const at = vendorParam ? ranked.findIndex((v) => v.key === vendorParam) : -1;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset the pager when the ranking changes
    setOffset(at > 0 ? at - (at % 2) : 0);
  }, [ranked, vendorParam]);

  const shown = ranked.slice(offset, offset + 2);
  const pairs = vendorSeries(scoped, vendorBuckets, shown.map((v) => v.key));
  const vendorColor = (i: number) => (i === 0 ? INK : LAVENDER_INK);

  const openVendor = (v: (typeof ranked)[number]) => router.push(v.vendorId ? `/billpay/vendors/${v.vendorId}` : `/card/transactions?tab=all&range=90d&q=${encodeURIComponent(v.name)}`);

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.target !== e.currentTarget) return;
    if (e.key === "ArrowRight" && page === 0) {
      e.preventDefault();
      setPage(1);
    }
    if (e.key === "ArrowLeft" && page === 1) {
      e.preventDefault();
      setPage(0);
    }
  }
  function onWheel(e: React.WheelEvent) {
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
    const w = wheel.current;
    const now = Date.now();
    if (now - w.at > 400) w.dx = 0;
    w.at = now;
    w.dx += e.deltaX;
    if (w.dx > 40 && page === 0) {
      setPage(1);
      w.dx = -1e6;
    }
    if (w.dx < -40 && page === 1) {
      setPage(0);
      w.dx = 1e6;
    }
  }

  const title = page === 0 ? "All spend" : "Top vendors";
  const fact = page === 0 ? `Card and invoices · ${rangeText}` : `Card and invoices · ${formatDate(vendorFrom)} – ${formatDate(TODAY)}${view === "month" ? " · vendor detail from August" : ""}`;

  return (
    <Card className={cn("flex flex-col outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30", className)} data-testid="spend-container" tabIndex={0} onKeyDown={onKeyDown} onWheel={onWheel} aria-roledescription="carousel" aria-label="Spend">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <CardTitle>{title}</CardTitle>
          <p className="mt-1 text-[0.8125rem] text-text-tertiary">{fact}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {page === 0 && view === "month" && <Legend items={[{ label: "Peak", color: SEASON_COLOR.peak }, { label: "Shoulder", color: SEASON_COLOR.shoulder }, { label: "Low", color: SEASON_COLOR.low }]} />}
          <SegmentedControl size="sm" role="tablist" ariaLabel="Spend by" active={view} onChange={(k) => setView(k as View)} segments={VIEWS.map((v) => ({ key: v, label: VIEW_LABEL[v] }))} />
        </div>
      </div>

      <div className="spend-viewport relative mt-5 overflow-hidden">
        <div className="spend-track flex" style={{ ["--page" as string]: page }} data-page={page + 1}>
          {/* Page 1: all spend */}
          <section className="spend-page w-full shrink-0" role="group" aria-roledescription="slide" aria-label="1 of 2" aria-hidden={page !== 0} inert={page !== 0} data-active={page === 0 || undefined}>
            <StackedCapsules
              ariaLabel={`Card and invoice spend by ${view}${scope ? ` at ${propertyName(scope)}` : ""}`}
              data={buckets.map((b) => {
                const season = seasonOf(b);
                const facts = [`Invoices ${money(b.invoices)}`, `Card ${money(b.card)}`];
                if (season) facts.push(season.fromLastYear ? `${SEASON_LABEL[season.season]} season, as last year` : `${SEASON_LABEL[season.season]} season · ${season.occupancy.toFixed(1)}% occupancy, from Sage Intacct`);
                return {
                  key: b.key,
                  label: b.label,
                  current: b.current,
                  currentLabel: CURRENT_LABEL[view],
                  band: season ? { color: SEASON_COLOR[season.season], label: season.season } : undefined,
                  segments: [
                    { value: b.invoices, color: INK },
                    { value: b.card, color: ORANGE },
                  ],
                  tooltip: { title: view === "month" ? monthName(b.key) : view === "week" ? `${formatDate(b.start)} – ${formatDate(b.end)}` : formatDate(b.start), tag: b.current ? CURRENT_LABEL[view] : undefined, amount: money(b.total), facts },
                };
              })}
            />
            <ul className="mt-5 flex min-h-[4.5rem] flex-col gap-1.5 text-[0.8125rem] tabular-nums" aria-label="Spend split">
              <li className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: INK }} aria-hidden />
                <span className="text-text-primary">Invoices</span>
                <span className="text-text-primary">{money(sums.invoices)}</span>
                <span className="text-text-tertiary">· {pct(sums.invoices, sums.total)}</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: ORANGE }} aria-hidden />
                <span className="text-text-primary">Card</span>
                <span className="text-text-primary">{money(sums.card)}</span>
                <span className="text-text-tertiary">· {pct(sums.card, sums.total)}</span>
              </li>
            </ul>
          </section>

          {/* Page 2: top vendors */}
          <section className="spend-page w-full shrink-0" role="group" aria-roledescription="slide" aria-label="2 of 2" aria-hidden={page !== 1} inert={page !== 1} data-active={page === 1 || undefined}>
            <div key={`${view}-${offset}-${scope}`} className="vendor-series">
              <PairedCapsules
                ariaLabel={`Spend with ${shown.map((v) => v.name).join(" and ")} by ${view}`}
                data={pairs.map((b) => ({
                  key: b.key,
                  label: b.label,
                  current: b.current,
                  currentLabel: CURRENT_LABEL[view],
                  values: b.vendors.map((v, i) => ({ value: v.total, color: vendorColor(i) })),
                  tooltip: { title: view === "month" ? monthName(b.key) : view === "week" ? `${formatDate(b.start)} – ${formatDate(b.end)}` : formatDate(b.start), amount: money(b.vendors.reduce((s, v) => s + v.total, 0)), facts: b.vendors.map((v, i) => `${shown[i]?.name}: ${money(v.total)} (card ${money(v.card)} · invoices ${money(v.invoices)})`) },
                }))}
              />
            </div>
            <div className="mt-5 flex min-h-[4.5rem] items-start justify-between gap-4">
              <ol key={`${offset}-${view}-${scope}`} className="vendor-rows flex min-w-0 flex-1 flex-col gap-1.5" aria-label="Top vendors">
                {shown.map((v, i) => (
                  <li key={v.key}>
                    <button type="button" onClick={() => openVendor(v)} className="-mx-2 flex w-full items-center gap-3 rounded-[0.75rem] px-2 py-0.5 text-left hover:bg-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30" data-testid="vendor-row">
                      <span className="w-7 shrink-0 text-[max(11px,0.75rem)] font-medium tabular-nums text-text-tertiary">#{offset + i + 1}</span>
                      <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: vendorColor(i) }} aria-hidden />
                      <Avatar name={v.name} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline gap-2 text-[0.8125rem]">
                          <span className="truncate font-medium text-text-primary">{v.name}</span>
                          <span className="tabular-nums text-text-primary">{money(v.total)}</span>
                          <span className="tabular-nums text-text-tertiary">· {pct(v.total, allInRange)}</span>
                        </span>
                        <span className="block truncate text-[max(11px,0.75rem)] tabular-nums text-text-tertiary">{v.card && v.invoices ? `card ${money(v.card)} · invoices ${money(v.invoices)}` : v.invoices ? "invoices only" : "card only"}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
              <Pager offset={offset} total={ranked.length} onChange={setOffset} />
            </div>
          </section>
        </div>
      </div>

      <div className="mt-4 flex items-center justify-center gap-3" data-testid="spend-pages">
        <div className="flex items-center gap-2">
          {[0, 1].map((p) => (
            <button key={p} type="button" aria-label={`Show page ${p + 1} of 2: ${p === 0 ? "All spend" : "Top vendors"}`} aria-current={page === p ? "true" : undefined} onClick={() => setPage(p)} className="flex h-4 w-4 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30">
              <span className={cn("block rounded-full bg-text-primary transition-all duration-200", page === p ? "h-2 w-2" : "h-1.5 w-1.5 opacity-20")} />
            </button>
          ))}
        </div>
        <button type="button" onClick={() => setPage(page === 0 ? 1 : 0)} aria-label={page === 0 ? "Next page: Top vendors" : "Previous page: All spend"} className="flex h-7 w-7 items-center justify-center rounded-full bg-surface-1 text-text-primary shadow-[0_0_0_1px_var(--color-border-strong)] hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30">
          {page === 0 ? <ChevronRight size="0.875rem" /> : <ChevronLeft size="0.875rem" />}
        </button>
      </div>
    </Card>
  );
}

"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { Card, CardTitle } from "@/components/primitives/card";
import { Avatar } from "@/components/primitives/avatar";
import { Drawer } from "@/components/primitives/drawer";
import { SegmentedControl } from "@/components/primitives/segmented";
import { INK, ORANGE, Legend } from "@/components/charts/grammar";
import { ColumnChart, HBar } from "@/components/charts/bars";
import { useQueryParams, useQueryState } from "@/hooks/use-query-state";
import { useAllSpend } from "./all-spend";
import { compactMoney } from "@/lib/logic/bar-geometry";
import { SEASON_COLOR, SEASON_LABEL, VENDORS_PER_PAGE, axisLabel, dailySeries, monthlySeries, pageStart, pagerLabel, rankVendors, sameMonthLastYear, searchVendors, seasonsFor, splitTotals, vendorPage, vendorRows, weeklySeries, type SpendBucket, type VendorRow } from "@/lib/data/all-spend";
import { PROPERTIES, propertyName } from "@/lib/data/properties";
import { formatCurrency, formatDate, money } from "@/lib/format";

/** Short money for the summary page ("$2.04M"). */
const compactK = (v: number) => formatCurrency(v, { compact: true }).replace(/K$/, "k");
import { TODAY } from "@/lib/seed/now";
import { SPEND_HISTORY } from "@/lib/seed/spend-history";

const VIEWS = ["day", "week", "month"] as const;
type View = (typeof VIEWS)[number];
const VIEW_LABEL: Record<View, string> = { day: "Day", week: "Week", month: "Month" };
const CURRENT_LABEL: Record<View, string> = { day: "Today", week: "This week", month: "Month to date" };
const PAGE_KEY = "atmos.spend-page";
const VIEW_KEY = "atmos.spend-view";
/** Vendor detail (invoices and card charges) starts here; earlier months exist only as totals. */
export const VENDOR_DETAIL_FROM = "2026-08";

const pct = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : "0%");
const monthName = (m: string, opts: Intl.DateTimeFormatOptions = { month: "long", year: "numeric" }) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString("en-US", { ...opts, timeZone: "UTC" });

function readSession(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}
function writeSession(key: string, v: string) {
  try {
    sessionStorage.setItem(key, v);
  } catch {
    // Storage blocked: the choice still applies, it just isn't remembered.
  }
}

/** "‹ 1–5 of 92 ›" with circular arrows, disabled at the ends. */
function Pager({ offset, total, onChange }: { offset: number; total: number; onChange: (o: number) => void }) {
  const btn = "flex h-7 w-7 items-center justify-center rounded-full bg-surface-1 text-text-primary shadow-[0_0_0_1px_var(--color-border-strong)] disabled:opacity-35 hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30";
  return (
    <div className="flex items-center gap-2 text-[max(11px,0.75rem)] tabular-nums text-text-secondary" data-testid="vendor-pager">
      <button type="button" className={btn} aria-label="Previous five vendors" disabled={offset <= 0} onClick={() => onChange(Math.max(0, offset - VENDORS_PER_PAGE))}>
        <ChevronLeft size="0.875rem" />
      </button>
      <span aria-live="polite">{pagerLabel(offset, total)}</span>
      <button type="button" className={btn} aria-label="Next five vendors" disabled={offset + VENDORS_PER_PAGE >= total} onClick={() => onChange(offset + VENDORS_PER_PAGE)}>
        <ChevronRight size="0.875rem" />
      </button>
    </div>
  );
}

const ROW_REM = 2.75;

/**
 * One ranked vendor: rank, avatar, the name with a stacked bar under it
 * (invoices ink, card orange, on the fixed scale), the amount and the share.
 * Hover tints the row and shows the exact split.
 */
function VendorRowButton({ v, share, onOpen, tipBelow, index }: { v: VendorRow; share: string; onOpen: () => void; tipBelow: boolean; index: number }) {
  return (
    <li className="group relative" style={{ height: `${ROW_REM}rem` }}>
      <button
        type="button"
        onClick={onOpen}
        className="grid h-full w-full grid-cols-[2rem_1.5rem_minmax(0,1fr)_4.75rem_2.75rem] items-center gap-x-3 rounded-[0.75rem] px-2 text-left transition-colors duration-[120ms] hover:bg-bg focus-visible:bg-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30"
        data-testid="vendor-row"
        data-rank={v.rank}
        aria-label={`#${v.rank} ${v.name}, ${money(v.total)}, ${share} of all spend. Invoices ${money(v.invoices)} · Card ${money(v.card)}`}
      >
        <span className="text-[max(11px,0.75rem)] font-normal tabular-nums text-text-tertiary">#{v.rank}</span>
        <Avatar name={v.name} size="xs" />
        <span className="flex min-w-0 flex-col gap-1">
          <span className="truncate text-[0.8125rem] font-normal leading-tight text-text-primary">{v.name}</span>
          <HBar
            thicknessRem={0.5}
            fraction={v.fraction}
            index={index}
            segments={[
              { value: v.invoices, color: INK },
              { value: v.card, color: ORANGE },
            ]}
          />
        </span>
        <span className="text-right text-[0.8125rem] tabular-nums text-text-primary">{compactMoney(v.total)}</span>
        <span className="text-right text-[max(11px,0.75rem)] tabular-nums text-text-tertiary">{share}</span>
      </button>
      <span role="tooltip" className={cn("pointer-events-none absolute left-[4.75rem] z-20 w-max rounded-[0.75rem] bg-surface-elevated px-3 py-2 text-[max(11px,0.75rem)] tabular-nums text-text-secondary opacity-0 shadow-pop transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100", tipBelow ? "top-[calc(100%-0.25rem)]" : "bottom-[calc(100%-0.25rem)]")} data-vendor-tip="">
        Invoices {compactK(v.invoices)} · Card {compactK(v.card)}
      </span>
    </li>
  );
}

function BarLegend() {
  return (
    <ul className="flex items-center gap-4 text-[max(11px,0.75rem)] text-text-secondary" aria-label="Bar colors">
      <li className="flex items-center gap-1.5">
        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: INK }} aria-hidden />
        Invoices
      </li>
      <li className="flex items-center gap-1.5">
        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: ORANGE }} aria-hidden />
        Card
      </li>
    </ul>
  );
}

/**
 * The Overview's spend container, two pages of one height under one Day /
 * Week / Month control. All spend: stacked columns (invoices ink, card
 * orange) on a quiet scale. Top vendors: a ranked list, five a page, every
 * bar on the #1 vendor's scale. Ink means invoices and orange means card on
 * both pages. Switch with the dots, the arrow, ←/→ when focused, or a swipe.
 */
export function SpendContainer({ className }: { className?: string }) {
  const router = useRouter();
  const { scoped, scope } = useAllSpend();
  const { get, set } = useQueryParams();
  const [view, setViewParam] = useQueryState<View>("spend", "week", VIEWS);
  const [page, setPageState] = useState(0);
  const [offset, setOffset] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  const [allOpen, setAllOpen] = useState(false);
  const [query, setQuery] = useState("");
  const wheel = useRef({ dx: 0, at: 0 });

  // The open page and the view are remembered for the session; ?spend-page=2&vendor=… (from the Top vendor insight) wins.
  useEffect(() => {
    const fromUrl = get("spend-page");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time sync from the URL and session storage
    setPageState(fromUrl === "2" ? 1 : fromUrl === "1" ? 0 : readSession(PAGE_KEY) === "1" ? 1 : 0);
  }, [get]);
  const viewRestored = useRef(false);
  useEffect(() => {
    if (viewRestored.current) return;
    viewRestored.current = true;
    const stored = readSession(VIEW_KEY) as View | null;
    if (!get("spend") && stored && stored !== view && (VIEWS as readonly string[]).includes(stored)) setViewParam(stored);
  }, [get, view, setViewParam]);
  const setView = (v: View) => {
    setViewParam(v);
    writeSession(VIEW_KEY, v);
    setHover(null);
  };

  const setPage = (p: number) => {
    setPageState(p);
    writeSession(PAGE_KEY, String(p));
    if (get("spend-page")) set({ "spend-page": null, vendor: null });
  };

  // Page 1: all spend by period.
  const props = useMemo(() => (scope ? PROPERTIES.filter((p) => p.code === scope) : PROPERTIES), [scope]);
  const seasons = useMemo(() => seasonsFor(props), [props]);
  const buckets: SpendBucket[] = useMemo(() => (view === "day" ? dailySeries(scoped, TODAY) : view === "week" ? weeklySeries(scoped, TODAY) : monthlySeries(SPEND_HISTORY, scoped, scope, TODAY)), [view, scoped, scope]);
  const sums = buckets.reduce((s, b) => ({ total: s.total + b.total, invoices: s.invoices + b.invoices, card: s.card + b.card }), { total: 0, invoices: 0, card: 0 });
  const seasonOf = (b: SpendBucket) => (view === "month" ? (seasons[b.key] ? { ...seasons[b.key], fromLastYear: false } : seasons[sameMonthLastYear(b.key)] ? { ...seasons[sameMonthLastYear(b.key)], fromLastYear: true } : null) : null);
  const rangeText = view === "month" ? `${monthName(buckets[0].key, { month: "short", year: "numeric" })} – ${formatDate(TODAY)}` : `${formatDate(buckets[0].start)} – ${formatDate(TODAY)}`;
  const periodName = (b: SpendBucket) => (view === "month" ? monthName(b.key, { month: "short", year: "numeric" }) : view === "week" ? `${formatDate(b.start)} – ${formatDate(b.end)}` : formatDate(b.start));
  const hovered = hover !== null ? buckets[hover] : null;

  // Page 2: vendors ranked over the period (from Aug 2026 in Month view, where vendor detail starts).
  const vendorFrom = view === "month" ? `${VENDOR_DETAIL_FROM}-01` : buckets[0].start;
  const inRange = useMemo(() => scoped.filter((r) => r.date >= vendorFrom && r.date <= TODAY), [scoped, vendorFrom]);
  const rows = useMemo(() => vendorRows(rankVendors(inRange)), [inRange]);
  const allInRange = useMemo(() => splitTotals(inRange).total, [inRange]);
  // A non-zero share under 0.5% reads "<1%", never "0%".
  const share = (v: VendorRow) => (v.total > 0 && allInRange > 0 && v.total / allInRange < 0.005 ? "<1%" : pct(v.total, allInRange));

  // Period or scope changes re-rank and reset to 1–5; the Top vendor link jumps to its vendor's page.
  const vendorParam = get("vendor");
  useEffect(() => {
    const at = vendorParam ? rows.findIndex((v) => v.key === vendorParam) : -1;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset the pager when the ranking changes
    setOffset(pageStart(at));
  }, [rows, vendorParam]);

  const shown = vendorPage(rows, offset);
  const found = useMemo(() => searchVendors(rows, query), [rows, query]);
  const openVendor = (v: VendorRow) => router.push(v.vendorId ? `/billpay/vendors/${v.vendorId}` : `/card/transactions?tab=all&range=90d&q=${encodeURIComponent(v.name)}`);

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
          <section className="spend-page spend-body flex w-full shrink-0 flex-col" role="group" aria-roledescription="slide" aria-label="1 of 2" aria-hidden={page !== 0} inert={page !== 0} data-active={page === 0 || undefined}>
            <div key={`${view}-${scope}`} className="chart-fade-in pt-2">
              <ColumnChart
                scale
                heightRem={14}
                onActive={setHover}
                ariaLabel={`Card and invoice spend by ${view}${scope ? ` at ${propertyName(scope)}` : ""}. ${compactMoney(sums.invoices)} invoices and ${compactMoney(sums.card)} card.`}
                data={buckets.map((b, i) => {
                  const season = seasonOf(b);
                  const facts = [`Invoices ${money(b.invoices)}`, `Card ${money(b.card)}`];
                  if (season) facts.push(season.fromLastYear ? `${SEASON_LABEL[season.season]} season, as last year` : `${SEASON_LABEL[season.season]} season · ${season.occupancy.toFixed(1)}% occupancy, from Sage Intacct`);
                  return {
                    key: b.key,
                    label: axisLabel(view, b, i, buckets.length),
                    current: b.current,
                    currentLabel: CURRENT_LABEL[view],
                    band: season ? { color: SEASON_COLOR[season.season], label: season.season } : undefined,
                    segments: [
                      { value: b.invoices, color: INK },
                      { value: b.card, color: ORANGE },
                    ],
                    tooltip: { title: view === "month" ? monthName(b.key) : periodName(b), tag: b.current ? CURRENT_LABEL[view] : undefined, amount: money(b.total), facts },
                  };
                })}
              />
            </div>
            <p className="mt-3 flex min-h-[1.25rem] flex-wrap items-center gap-x-4 gap-y-1 text-[0.8125rem] tabular-nums" aria-live="polite" data-testid="spend-legend">
              {hovered && <span className="font-normal text-text-primary">{periodName(hovered)}</span>}
              <span className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: INK }} aria-hidden />
                <span className="text-text-primary">Invoices {compactMoney(hovered ? hovered.invoices : sums.invoices)}</span>
                {!hovered && <span className="text-text-tertiary">· {pct(sums.invoices, sums.total)}</span>}
              </span>
              <span className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: ORANGE }} aria-hidden />
                <span className="text-text-primary">Card {compactMoney(hovered ? hovered.card : sums.card)}</span>
                {!hovered && <span className="text-text-tertiary">· {pct(sums.card, sums.total)}</span>}
              </span>
            </p>
          </section>

          {/* Page 2: top vendors, a ranked list on a fixed scale */}
          <section className="spend-page spend-body flex w-full shrink-0 flex-col" role="group" aria-roledescription="slide" aria-label="2 of 2" aria-hidden={page !== 1} inert={page !== 1} data-active={page === 1 || undefined}>
            <BarLegend />
            <ol key={`${offset}-${view}-${scope}`} className="vendor-rows mt-2 flex flex-col" aria-label="Top vendors" data-scale-max={rows[0]?.total ?? 0}>
              {shown.map((v, i) => (
                <VendorRowButton key={v.key} v={v} share={share(v)} onOpen={() => openVendor(v)} tipBelow={i < 3} index={i} />
              ))}
            </ol>
            <div className="mt-auto flex items-center justify-between gap-4 pt-3">
              <button type="button" onClick={() => setAllOpen(true)} className="text-[0.8125rem] font-normal text-text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30">
                See all vendors
              </button>
              <Pager offset={offset} total={rows.length} onChange={setOffset} />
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

      <Drawer open={allOpen} onClose={() => setAllOpen(false)} title="All vendors" subtitle={`Card and invoices · ${formatDate(vendorFrom)} – ${formatDate(TODAY)} · ${rows.length} vendors`}>
        <label className="mb-3 flex h-9 items-center gap-2 rounded-full bg-surface-2 px-3.5 text-[0.8125rem] text-text-secondary">
          <Search size="0.875rem" aria-hidden />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search vendors" aria-label="Search vendors" className="min-w-0 flex-1 bg-transparent text-text-primary outline-none placeholder:text-text-tertiary" />
        </label>
        <BarLegend />
        <ol className="mt-2 flex flex-col" aria-label="All vendors" data-testid="all-vendors">
          {found.map((v, i) => (
            <VendorRowButton key={v.key} v={v} share={share(v)} onOpen={() => openVendor(v)} tipBelow index={Math.min(i, 10)} />
          ))}
        </ol>
        {found.length === 0 && <p className="py-6 text-center text-[0.8125rem] text-text-tertiary">No vendor matches “{query}”.</p>}
      </Drawer>
    </Card>
  );
}

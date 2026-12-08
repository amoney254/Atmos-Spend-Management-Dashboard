import type { Bill, CardTransaction, Department, PropertyOwner, Property } from "@/lib/types";
import { addDays, diffDays, type ISODate } from "@/lib/dates";
import { billCounts, isCapexGl } from "@/lib/logic/spend";
import { fromCents, toCents } from "@/lib/logic/money";
import { CHART_OF_ACCOUNTS } from "@/lib/seed/chart-of-accounts";
import { HISTORY_MONTHS, occupancyForMonth, type MonthSpend } from "@/lib/seed/spend-history";

// All spend: card and invoices, the two ways money leaves for vendors.
// - Card: posted charges (cleared, never declined), by transaction date.
// - Invoices: bills by invoice date, excluding drafts, void and sent back.
// Allocated charges and bills count by each property's share. Capital
// projects are kept out, as everywhere else operating spend is shown.

export type AllSpendSource = "card" | "invoice";
export type AllSpendRecord = { id: string; source: AllSpendSource; date: ISODate; owner: PropertyOwner; amount: number; department: Department; category: string; vendor: string; vendorKey: string; vendorId?: string | null };

const GL_NAME = new Map(CHART_OF_ACCOUNTS.map((a) => [a.code, a.name]));

/** One key per vendor across card and invoices: "Home Depot Pro" and "The Home Depot, Inc." match. */
export function normalizeVendor(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9 ]+/g, " ")
    .split(/\s+/)
    .filter((w) => w && !["the", "inc", "llc", "co", "corp", "corporation", "company", "ltd", "business", "pro", "professional", "and"].includes(w))
    .join(" ");
}

export function allSpendRecords(input: { bills: Bill[]; txns: CardTransaction[]; vendorName: (id: string | null) => string }, start: ISODate, end: ISODate): AllSpendRecord[] {
  const out: AllSpendRecord[] = [];
  for (const t of input.txns) {
    if (t.status !== "cleared" || t.date < start || t.date > end || isCapexGl(t.glAccount)) continue;
    const base = { id: t.id, source: "card" as const, date: t.date, department: t.department, category: t.category, vendor: t.merchant, vendorKey: normalizeVendor(t.merchant) };
    if (t.allocationSplits) for (const s of t.allocationSplits) out.push({ ...base, owner: s.propertyCode, amount: s.amount });
    else out.push({ ...base, owner: t.propertyCode, amount: t.amount });
  }
  for (const b of input.bills) {
    if (!billCounts(b) || b.invoiceDate < start || b.invoiceDate > end || isCapexGl(b.glAccount)) continue;
    const vendor = input.vendorName(b.vendorId);
    const base = { id: b.id, source: "invoice" as const, date: b.invoiceDate, department: b.department, category: (b.glAccount && GL_NAME.get(b.glAccount)) || "Uncategorized", vendor, vendorKey: normalizeVendor(vendor), vendorId: b.vendorId };
    if (b.allocation && b.allocation.splits.length > 1) for (const s of b.allocation.splits) out.push({ ...base, owner: s.propertyCode, amount: s.amount });
    else out.push({ ...base, owner: b.propertyCode ?? "GROUP", amount: b.total });
  }
  return out;
}

export function inScope(records: AllSpendRecord[], scope: string | null): AllSpendRecord[] {
  return scope ? records.filter((r) => r.owner === scope) : records;
}

const sum = (rs: { amount: number }[]) => fromCents(rs.reduce((s, r) => s + toCents(r.amount), 0));

export function splitTotals(rs: AllSpendRecord[]) {
  const card = sum(rs.filter((r) => r.source === "card"));
  const invoices = sum(rs.filter((r) => r.source === "invoice"));
  return { total: fromCents(toCents(card) + toCents(invoices)), card, invoices };
}

function topBy<K extends string>(rs: AllSpendRecord[], key: (r: AllSpendRecord) => K): { key: K; amount: number }[] {
  const m = new Map<K, number>();
  for (const r of rs) m.set(key(r), (m.get(key(r)) ?? 0) + toCents(r.amount));
  return [...m.entries()].map(([k, c]) => ({ key: k, amount: fromCents(c) })).sort((a, b) => b.amount - a.amount);
}

export type Mover = { department: Department; now: number; before: number; change: number };

/** The insight row: what this period's card and invoice spend went to, against the same days of the month before. */
export function allSpendInsights(current: AllSpendRecord[], previous: AllSpendRecord[]) {
  const dept = topBy(current, (r) => r.department)[0];
  const category = topBy(current, (r) => r.category)[0];
  const property = topBy(current.filter((r) => r.owner !== "GROUP"), (r) => r.owner)[0];
  const vendorTop = topBy(current, (r) => r.vendorKey)[0];
  const vendorRecs = vendorTop ? current.filter((r) => r.vendorKey === vendorTop.key) : [];
  const vendor = vendorTop
    ? { key: vendorTop.key, name: topBy(vendorRecs, (r) => r.vendor)[0].key, ...splitTotals(vendorRecs) }
    : null;
  // Largest single charge or invoice (allocated items summed back to one).
  const whole = topBy(current, (r) => `${r.source}:${r.id}`)[0];
  const largest = whole ? { ...current.find((r) => `${r.source}:${r.id}` === whole.key)!, amount: whole.amount } : null;
  const before = new Map(topBy(previous, (r) => r.department).map((x) => [x.key, x.amount]));
  const nowBy = topBy(current, (r) => r.department);
  const keys = new Set<Department>([...nowBy.map((x) => x.key), ...before.keys()]);
  const movers: Mover[] = [...keys]
    .map((d) => {
      const now = nowBy.find((x) => x.key === d)?.amount ?? 0;
      const b = before.get(d) ?? 0;
      return { department: d, now, before: b, change: fromCents(toCents(now) - toCents(b)) };
    })
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
  return { dept, category, property, vendor, largest, movers: movers.slice(0, 2) };
}

// ---------- Spend over time ----------

export type SpendBucket = { key: string; start: ISODate; end: ISODate; label: string; card: number; invoices: number; total: number; current: boolean };

function bucket(rs: AllSpendRecord[], key: string, start: ISODate, end: ISODate, label: string, current: boolean): SpendBucket {
  const t = splitTotals(rs.filter((r) => r.date >= start && r.date <= end));
  return { key, start, end, label, ...t, current };
}

const SHORT = (d: ISODate) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** The last 30 days, today last. */
export function dailySeries(rs: AllSpendRecord[], today: ISODate): SpendBucket[] {
  return Array.from({ length: 30 }, (_, i) => {
    const d = addDays(today, i - 29);
    return bucket(rs, d, d, d, SHORT(d), d === today);
  });
}

/** Monday of a date's week. */
export function weekStart(d: ISODate): ISODate {
  const dow = new Date(`${d}T12:00:00Z`).getUTCDay();
  return addDays(d, -((dow + 6) % 7));
}

/** The last 13 weeks, Monday to Sunday, this week last. */
export function weeklySeries(rs: AllSpendRecord[], today: ISODate): SpendBucket[] {
  const thisWeek = weekStart(today);
  return Array.from({ length: 13 }, (_, i) => {
    const s = addDays(thisWeek, (i - 12) * 7);
    return bucket(rs, s, s, addDays(s, 6), SHORT(s), s === thisWeek);
  });
}

const MONTH_LABEL = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });
const lastDayOf = (m: string) => {
  const [y, mo] = m.split("-").map(Number);
  return `${m}-${String(new Date(Date.UTC(y, mo, 0)).getUTCDate()).padStart(2, "0")}`;
};

/**
 * Oct 2025 to Oct 2026: closed months from the spend history (card and
 * invoices), the current month to date from the records.
 */
export function monthlySeries(history: Record<PropertyOwner, MonthSpend[]>, current: AllSpendRecord[], scope: string | null, today: ISODate): SpendBucket[] {
  const owners = (scope ? [scope] : Object.keys(history)) as PropertyOwner[];
  const closed = HISTORY_MONTHS.map((m) => {
    let card = 0;
    let invoices = 0;
    for (const o of owners) {
      const row = history[o]?.find((x) => x.month === m);
      if (row) {
        card += toCents(row.card);
        invoices += toCents(row.bills);
      }
    }
    return { key: m, start: `${m}-01`, end: lastDayOf(m), label: MONTH_LABEL(m), card: fromCents(card), invoices: fromCents(invoices), total: fromCents(card + invoices), current: false };
  });
  const month = today.slice(0, 7);
  const now = bucket(inScope(current, scope), month, `${month}-01`, today, MONTH_LABEL(month), true);
  return [...closed, now];
}

// ---------- Seasons ----------

export type Season = "peak" | "shoulder" | "low";
export const SEASON_LABEL: Record<Season, string> = { peak: "Peak", shoulder: "Shoulder", low: "Low" };
export const SEASON_COLOR: Record<Season, string> = { peak: "#F3E7D3", shoulder: "#F1EEE8", low: "#ECEAF6" };

/** Occupancy for a closed month: one property's own, or the group weighted by rooms. From Sage Intacct statistical accounts. */
export function monthOccupancy(properties: Pick<Property, "code" | "rooms" | "occupancyByMonth" | "occupancySameMonthLastYear" | "typicalOccupancyOctober">[], month: string): number {
  const rooms = properties.reduce((s, p) => s + p.rooms, 0);
  return Math.round((properties.reduce((s, p) => s + occupancyForMonth(p as Property, month) * p.rooms, 0) / rooms) * 10) / 10;
}

/**
 * Peak, shoulder and low by occupancy terciles across the 12 closed months.
 * The open month takes the season of the same month last year.
 */
export function seasonsFor(properties: Parameters<typeof monthOccupancy>[0], months: string[] = HISTORY_MONTHS): Record<string, { season: Season; occupancy: number }> {
  const occ = months.map((m) => ({ m, o: monthOccupancy(properties, m) }));
  const ranked = [...occ].sort((a, b) => b.o - a.o);
  const third = Math.ceil(ranked.length / 3);
  const out: Record<string, { season: Season; occupancy: number }> = {};
  ranked.forEach((x, i) => (out[x.m] = { season: i < third ? "peak" : i < third * 2 ? "shoulder" : "low", occupancy: x.o }));
  return out;
}

export function sameMonthLastYear(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return `${y - 1}-${String(m).padStart(2, "0")}`;
}

/** Same days of the previous month, for "vs same days last month". */
export function sameDaysLastMonth(start: ISODate, end: ISODate): { start: ISODate; end: ISODate } {
  const [y, m] = start.split("-").map(Number);
  const prevMonth = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
  const days = diffDays(start, end);
  const pStart = `${prevMonth}-01`;
  const pEnd = addDays(pStart, days) > lastDayOf(prevMonth) ? lastDayOf(prevMonth) : addDays(pStart, days);
  return { start: pStart, end: pEnd };
}

// ---------- Top vendors ----------

export type RankedVendor = { key: string; name: string; total: number; card: number; invoices: number; share: number; vendorId: string | null };

/**
 * Vendors ranked by total spend across card and invoices, one row per
 * normalized name ("Sysco" on the card and "Sysco Corporation" on invoices
 * are one vendor). The display name is the invoice vendor's name when there
 * is one, else the merchant's. Ties break by name.
 */
export function rankVendors(records: AllSpendRecord[]): RankedVendor[] {
  const all = toCents(splitTotals(records).total);
  const by = new Map<string, AllSpendRecord[]>();
  for (const r of records) by.set(r.vendorKey, [...(by.get(r.vendorKey) ?? []), r]);
  const rows = [...by.entries()].map(([key, rs]) => {
    const t = splitTotals(rs);
    const invoice = rs.find((r) => r.source === "invoice");
    const name = invoice?.vendor ?? topBy(rs, (r) => r.vendor)[0].key;
    return { key, name, total: t.total, card: t.card, invoices: t.invoices, share: all ? toCents(t.total) / all : 0, vendorId: invoice?.vendorId ?? null };
  });
  return rows.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
}

export const VENDORS_PER_PAGE = 5;

/** A ranked vendor with its true rank and its bar length on the fixed scale. */
export type VendorRow = RankedVendor & { rank: number; fraction: number };

/**
 * Rank numbers and bar lengths on one fixed scale: each bar is the vendor's
 * total over the #1 vendor's total for the period, on every page. Paging
 * never rescales; only a new period or scope (a new ranking) does.
 */
export function vendorRows(ranked: RankedVendor[]): VendorRow[] {
  const top = ranked[0]?.total ?? 0;
  return ranked.map((v, i) => ({ ...v, rank: i + 1, fraction: top > 0 ? v.total / top : 0 }));
}

/** One page of rows, starting at `offset`. */
export function vendorPage<T>(rows: T[], offset: number, size = VENDORS_PER_PAGE): T[] {
  return rows.slice(offset, offset + size);
}

/** "1–5 of 92"; the last page shows the remainder ("91–92 of 92"). */
export function pagerLabel(offset: number, total: number, size = VENDORS_PER_PAGE): string {
  if (total === 0) return "0 of 0";
  return `${offset + 1}–${Math.min(offset + size, total)} of ${total}`;
}

/** The first row of the page that holds rank index `at`. */
export function pageStart(at: number, size = VENDORS_PER_PAGE): number {
  return at > 0 ? at - (at % size) : 0;
}

/** Search by name; each row keeps its true rank. */
export function searchVendors(rows: VendorRow[], query: string): VendorRow[] {
  const q = normalizeVendor(query);
  const raw = query.trim().toLowerCase();
  if (!raw) return rows;
  return rows.filter((r) => r.name.toLowerCase().includes(raw) || (q && r.key.includes(q)));
}

/**
 * X-axis labels. Day: every 3rd day counting back from today, so today is
 * labeled. Week: the week's start date ("Oct 12"). Month: "Oct", with the
 * year on January ("Jan 2026").
 */
export function axisLabel(view: "day" | "week" | "month", b: Pick<SpendBucket, "key" | "start" | "label">, index: number, count: number): string {
  if (view === "day") return (count - 1 - index) % 3 === 0 ? b.label : "";
  if (view === "week") return SHORT(b.start);
  return b.key.endsWith("-01") ? `${MONTH_LABEL(b.key)} ${b.key.slice(0, 4)}` : MONTH_LABEL(b.key);
}

/** The date range a Day / Week / Month view covers. */
export function viewRange(view: "day" | "week" | "month", today: ISODate): { start: ISODate; end: ISODate } {
  if (view === "day") return { start: addDays(today, -29), end: today };
  if (view === "week") return { start: addDays(weekStart(today), -84), end: today };
  return { start: `${HISTORY_MONTHS[0]}-01`, end: today };
}

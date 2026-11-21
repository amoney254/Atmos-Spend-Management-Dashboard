import type { Bill, CardTransaction, Department, Expense, Property, PropertyCode, PropertyOwner, Vendor } from "@/lib/types";
import type { PolicyStatus } from "@/lib/policy/types";
import { addDays, diffDays, type ISODate } from "@/lib/dates";
import { TODAY } from "@/lib/seed/now";
import { HISTORY_MONTHS, SPEND_HISTORY, monthTotal, occupancyForMonth, type MonthSpend } from "@/lib/seed/spend-history";
import { spendRecords, sumAmounts, type SpendRecord, type SpendSource } from "@/lib/logic/spend";
import { linearRegression } from "@/lib/chart-utils";
import { PROPERTIES } from "./properties";

// The definitions behind the Properties pages. The list and the detail page
// both read from here, so they always agree.

export type SpendInputs = { bills: Bill[]; txns: CardTransaction[]; expenses: Expense[]; vendors: Vendor[] };

export const MONTH_START = `${TODAY.slice(0, 7)}-01`;
/** Calendar days of October so far, for pro-rating month-to-date spend. */
export const DAYS_ELAPSED = diffDays(MONTH_START, TODAY) + 1;
export const DAYS_IN_MONTH = 31;
/** Nov 2025 – Oct 2026. */
export const SERIES_MONTHS = [...HISTORY_MONTHS.slice(1), TODAY.slice(0, 7)];

export function records(inputs: SpendInputs, start: ISODate, end: ISODate): SpendRecord[] {
  const vendorName = (id: string | null) => inputs.vendors.find((v) => v.id === id)?.name ?? "Unknown vendor";
  return spendRecords({ bills: inputs.bills, txns: inputs.txns, expenses: inputs.expenses, vendorName }, start, end);
}

/** Operating spend (capex excluded) for one owner, or every owner when null. */
export function spendOf(recs: SpendRecord[], owner: PropertyOwner | null): number {
  return sumAmounts(recs.filter((r) => !r.capex && (owner === null || r.owner === owner)));
}

export function spendBySource(recs: SpendRecord[], owner: PropertyOwner | null): Record<SpendSource, number> {
  const mine = recs.filter((r) => !r.capex && (owner === null || r.owner === owner));
  return { bill: sumAmounts(mine.filter((r) => r.source === "bill")), card: sumAmounts(mine.filter((r) => r.source === "card")), expense: sumAmounts(mine.filter((r) => r.source === "expense")) };
}

/** The last closed month: occupancy statistics from Sage Intacct stop here. */
export const CLOSED_MONTH = { start: "2026-09-01", end: "2026-09-30", label: "September" } as const;

/**
 * Occupied room nights between two dates, from Sage Intacct statistical
 * accounts, counting closed months only (Atmos has no PMS, so the open month
 * has no occupancy).
 */
export function occupiedRoomNights(p: Property, start: ISODate, end: ISODate): number {
  let nights = 0;
  for (let d = start; d <= end; d = addDays(d, 1)) {
    const month = d.slice(0, 7);
    if (d > CLOSED_MONTH.end) continue;
    nights += (p.rooms * occupancyForMonth(p, month)) / 100;
  }
  return Math.round(nights);
}

/** Available room nights over the same nights `occupiedRoomNights` counts. */
export function availableRoomNights(p: Property, start: ISODate, end: ISODate): number {
  let nights = 0;
  for (let d = start; d <= end; d = addDays(d, 1)) {
    if (d > CLOSED_MONTH.end) continue;
    nights += p.rooms;
  }
  return nights;
}

export function portfolioRoomNights(props: Property[], start: ISODate, end: ISODate): number {
  return props.reduce((s, p) => s + occupiedRoomNights(p, start, end), 0);
}

/** Budgeted cost per occupied room across departments. */
export function budgetPerOccupiedRoom(p: Property, dept?: Department): number {
  if (dept) return p.budgetCostPerOccupiedRoom[dept] ?? 0;
  return Math.round(Object.values(p.budgetCostPerOccupiedRoom).reduce((a, b) => a + (b ?? 0), 0) * 100) / 100;
}

export function costPerOccupiedRoom(spend: number, nights: number): number {
  return nights > 0 ? Math.round((spend / nights) * 100) / 100 : 0;
}

/** Month-to-date spend pro-rated to the full month. */
export function projectMonth(mtd: number): number {
  return Math.round((mtd / DAYS_ELAPSED) * DAYS_IN_MONTH * 100) / 100;
}

/** History for an owner (Group included), as monthly totals. */
export function historyFor(owner: PropertyOwner): MonthSpend[] {
  return SPEND_HISTORY[owner];
}

export type SpendSeries = { months: string[]; values: number[]; mtd: number; projected: number; trend: number[]; vsTrendPct: number; over12Pct: number };

/** 12 monthly points, Nov 2025 – Oct 2026; October is projected from month to date. */
export function spendSeries(history: number[], mtd: number): SpendSeries {
  const projected = projectMonth(mtd);
  const values = [...history, projected];
  const { trendLine } = linearRegression(values);
  const last = trendLine[trendLine.length - 1];
  return {
    months: SERIES_MONTHS,
    values,
    mtd,
    projected,
    trend: trendLine,
    vsTrendPct: last ? ((projected - last) / last) * 100 : 0,
    over12Pct: trendLine[0] ? ((last - trendLine[0]) / Math.abs(trendLine[0])) * 100 : 0,
  };
}

export function historyTotals(owners: PropertyOwner[]): number[] {
  return HISTORY_MONTHS.slice(1).map((_, i) => owners.reduce((s, o) => s + monthTotal(historyFor(o)[i + 1]), 0));
}

// --- Needs attention ---------------------------------------------------------

export type AttentionKind = "bill" | "card" | "expense";
export type AttentionCategory = "bill-flagged" | "bill-missing" | "bill-awaiting" | "card-outside" | "card-needs-info" | "expense-outside" | "expense-needs-info";
export type AttentionItem = { id: string; kind: AttentionKind; category: AttentionCategory; description: string; amount: number; date: ISODate; href: string; detail?: string };

const MISSING_TEXT: Record<string, string> = { "missing-po": "PO", "missing-w9": "W-9", "missing-receipt-of-goods": "receipt of goods", "missing-coi": "COI" };
const FLAG_TEXT: Record<string, string> = { "possible-duplicate": "possible duplicate", "bank-details-changed": "bank details changed" };
const OPEN_BILL = new Set(["needs-approval", "scheduled", "processing", "sent-back", "failed"]);

function billOwners(b: Bill): PropertyCode[] {
  if (b.allocation && b.allocation.splits.length > 1) return b.allocation.splits.map((s) => s.propertyCode);
  return b.propertyCode ? [b.propertyCode] : [];
}

/**
 * Items that need attention at a property. Each item counts once: a bill
 * that is flagged counts as flagged, else as missing an item, else as
 * waiting for approval.
 */
export function needsAttention(code: PropertyCode, inputs: { bills: Bill[]; txns: CardTransaction[]; expenses: Expense[]; vendors: Vendor[]; txnPolicy: Map<string, { status: PolicyStatus }>; expensePolicy: Map<string, { status: PolicyStatus }> }): AttentionItem[] {
  const vendorName = (id: string | null) => inputs.vendors.find((v) => v.id === id)?.name ?? "Unknown vendor";
  const out: AttentionItem[] = [];
  for (const b of inputs.bills) {
    if (!OPEN_BILL.has(b.status) || !billOwners(b).includes(code)) continue;
    const name = `${vendorName(b.vendorId)} ${b.invoiceNumber}`;
    const base = { id: b.id, kind: "bill" as const, amount: b.total, date: b.receivedAt.slice(0, 10), href: `/billpay/bills/${b.id}` };
    if (b.flags.length) out.push({ ...base, category: "bill-flagged", description: name, detail: b.flags.map((f) => FLAG_TEXT[f]).join(", ") });
    else if (b.missingItems.length) out.push({ ...base, category: "bill-missing", description: name, detail: `Missing ${b.missingItems.map((m) => MISSING_TEXT[m]).join(", ")}` });
    else if (b.status === "needs-approval") out.push({ ...base, category: "bill-awaiting", description: name, detail: "Waiting for approval" });
  }
  for (const t of inputs.txns) {
    if (t.propertyCode !== code || t.status === "declined") continue;
    const s = inputs.txnPolicy.get(t.id)?.status;
    if (s === "outside" || s === "needs-info") out.push({ id: t.id, kind: "card", category: s === "outside" ? "card-outside" : "card-needs-info", description: `${t.merchant} · ${t.cardholderName}`, amount: t.amount, date: t.date, href: `/card/transactions?txn=${t.id}`, detail: s === "outside" ? "Outside policy" : "Needs information" });
  }
  for (const e of inputs.expenses) {
    if (e.propertyCode !== code) continue;
    const s = inputs.expensePolicy.get(e.id)?.status;
    if (s === "outside" || s === "needs-info") out.push({ id: e.id, kind: "expense", category: s === "outside" ? "expense-outside" : "expense-needs-info", description: `${e.merchant} · ${e.employeeName}`, amount: e.amount, date: e.date, href: `/expenses/${e.id}`, detail: s === "outside" ? "Outside policy" : "Needs information" });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

const CATEGORY_TEXT: Record<AttentionCategory, [string, string]> = {
  "bill-awaiting": ["invoice awaiting approval", "invoices awaiting approval"],
  "bill-flagged": ["invoice flagged", "invoices flagged"],
  "bill-missing": ["invoice with a missing item", "invoices with a missing item"],
  "card-outside": ["card transaction outside policy", "card transactions outside policy"],
  "card-needs-info": ["card transaction needing information", "card transactions needing information"],
  "expense-outside": ["expense outside policy", "expenses outside policy"],
  "expense-needs-info": ["expense needing information", "expenses needing information"],
};
const ORDER: AttentionCategory[] = ["bill-awaiting", "bill-flagged", "bill-missing", "card-outside", "card-needs-info", "expense-outside", "expense-needs-info"];

/** "2 bills awaiting approval · 1 bill with a missing W-9 · 1 card transaction outside policy" */
export function attentionBreakdown(items: AttentionItem[]): string {
  const parts: string[] = [];
  for (const c of ORDER) {
    const mine = items.filter((i) => i.category === c);
    if (!mine.length) continue;
    if (c === "bill-missing") {
      const what = new Map<string, number>();
      for (const i of mine) {
        const k = i.detail?.replace(/^Missing /, "") ?? "item";
        what.set(k, (what.get(k) ?? 0) + 1);
      }
      for (const [k, n] of what) parts.push(`${n} ${n === 1 ? "invoice" : "invoices"} with a missing ${k}`);
    } else parts.push(`${mine.length} ${CATEGORY_TEXT[c][mine.length === 1 ? 0 : 1]}`);
  }
  return parts.join(" · ");
}

/** The detail tab with the most items: Bills, Card or Expenses. */
export function attentionTab(items: AttentionItem[]): "bills" | "card" | "expenses" {
  const n = (k: AttentionKind) => items.filter((i) => i.kind === k).length;
  const ranked = (["bills", "card", "expenses"] as const).map((t, i) => ({ t, n: n((["bill", "card", "expense"] as const)[i]) })).sort((a, b) => b.n - a.n);
  return ranked[0].t;
}

export function hasFlaggedBill(items: AttentionItem[]): boolean {
  return items.some((i) => i.category === "bill-flagged");
}

export function allProperties(): Property[] {
  return PROPERTIES;
}

// --- Spend for any date range ---------------------------------------------------

/** First month the detailed records cover in full; earlier months come from the spend history. */
export const RECORDS_FROM_MONTH = "2026-08";

export type RangeSpend = { total: number; bySource: Record<SpendSource, number>; byDepartment: Partial<Record<Department, number>> };

function monthsBetween(start: ISODate, end: ISODate): string[] {
  const out: string[] = [];
  for (let m = start.slice(0, 7); m <= end.slice(0, 7); ) {
    out.push(m);
    const [y, mm] = m.split("-").map(Number);
    m = mm === 12 ? `${y + 1}-01` : `${y}-${String(mm + 1).padStart(2, "0")}`;
  }
  return out;
}

function monthEnd(month: string): ISODate {
  const [y, m] = month.split("-").map(Number);
  return `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`;
}

/**
 * Operating spend for an owner over a range: detailed records from August
 * 2026, the spend history (pro-rated by days) for earlier months.
 */
export function rangeSpend(owner: PropertyOwner, inputs: SpendInputs, start: ISODate, end: ISODate): RangeSpend {
  const bySource: Record<SpendSource, number> = { bill: 0, card: 0, expense: 0 };
  const byDepartment: Partial<Record<Department, number>> = {};
  const add = (dept: Department, v: number) => (byDepartment[dept] = Math.round(((byDepartment[dept] ?? 0) + v) * 100) / 100);
  for (const month of monthsBetween(start, end)) {
    const s = start > `${month}-01` ? start : `${month}-01`;
    const e = end < monthEnd(month) ? end : monthEnd(month);
    if (month >= RECORDS_FROM_MONTH) {
      const recs = records(inputs, s, e).filter((r) => !r.capex && r.owner === owner);
      for (const r of recs) {
        bySource[r.source] = Math.round((bySource[r.source] + r.amount) * 100) / 100;
        add(r.department, r.amount);
      }
    } else {
      const h = historyFor(owner).find((m) => m.month === month);
      if (!h) continue;
      const share = (diffDays(s, e) + 1) / (diffDays(`${month}-01`, monthEnd(month)) + 1);
      bySource.bill += Math.round(h.bills * share * 100) / 100;
      bySource.card += Math.round(h.card * share * 100) / 100;
      bySource.expense += Math.round(h.expenses * share * 100) / 100;
      for (const [d, v] of Object.entries(h.byDepartment)) add(d as Department, (v ?? 0) * share);
    }
  }
  return { total: Math.round((bySource.bill + bySource.card + bySource.expense) * 100) / 100, bySource, byDepartment };
}

/** The comparison period: September at the same days for month to date, otherwise the same length just before. */
export function previousPeriod(start: ISODate, end: ISODate, isMtd: boolean): { start: ISODate; end: ISODate } {
  if (isMtd) {
    const [y, m] = start.slice(0, 7).split("-").map(Number);
    const prior = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
    const days = diffDays(start, end);
    return { start: `${prior}-01`, end: addDays(`${prior}-01`, days) };
  }
  const len = diffDays(start, end) + 1;
  return { start: addDays(start, -len), end: addDays(start, -1) };
}

// --- Daily spend and pace ---------------------------------------------------------

export const PRIOR_MONTH = { start: "2026-09-01", end: "2026-09-30" } as const;

/** Operating spend per day for an owner (capex excluded), one value per calendar day from start to end. */
export function dailySpend(recs: SpendRecord[], owner: PropertyOwner, start: ISODate, end: ISODate): number[] {
  const days = diffDays(start, end) + 1;
  const cents = Array.from({ length: days }, () => 0);
  for (const r of recs) {
    if (r.capex || r.owner !== owner || r.date < start || r.date > end) continue;
    cents[diffDays(start, r.date)] += Math.round(r.amount * 100);
  }
  return cents.map((c) => c / 100);
}

export function cumulative(xs: number[]): number[] {
  let run = 0;
  return xs.map((x) => (run = Math.round((run + x) * 100) / 100));
}

export type PaceSeries = { oct: number[]; sep: number[]; octToDate: number; sepToDate: number; vsPacePct: number };

/** Cumulative October to date against cumulative September over the same days of the month. */
export function paceSeries(octDaily: number[], sepDaily: number[]): PaceSeries {
  const oct = cumulative(octDaily);
  const sep = cumulative(sepDaily.slice(0, octDaily.length));
  const octToDate = oct[oct.length - 1] ?? 0;
  const sepToDate = sep[sep.length - 1] ?? 0;
  return { oct, sep, octToDate, sepToDate, vsPacePct: sepToDate ? ((octToDate - sepToDate) / sepToDate) * 100 : 0 };
}

export function addSeries(a: number[], b: number[]): number[] {
  return a.map((v, i) => Math.round((v + (b[i] ?? 0)) * 100) / 100);
}

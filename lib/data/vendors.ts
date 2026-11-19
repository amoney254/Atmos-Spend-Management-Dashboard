import type { Bill, Vendor } from "@/lib/types";
import { addDays, addMonths, diffDays, type ISODate } from "@/lib/dates";
import { TODAY } from "@/lib/seed/now";
import { mulberry32 } from "@/lib/seed/rng";
import { historicalSpend } from "@/lib/seed/vendors";
import { UNPAID_STATUSES, sum } from "./bills";

export const VENDOR_STATUS_LABEL: Record<Vendor["status"], string> = { active: "Active", inactive: "Inactive", "pending-approval": "Pending approval" };

export function vendorBills(vendorId: string, bills: Bill[]): Bill[] {
  return bills.filter((b) => b.vendorId === vendorId);
}

const paidOf = (bs: Bill[]) => bs.filter((b) => b.status === "paid" || b.status === "processing");

/** Spend in a date range: seeded history before Aug 1 plus paid bills. */
export function vendorSpendInRange(v: Vendor, bills: Bill[], start: ISODate, end: ISODate): number {
  const months = vendorMonthlySpend(v, bills, 12);
  return sum(months.filter((m) => m.month >= start.slice(0, 7) && m.month <= end.slice(0, 7)).map((m) => m.amount));
}

export function vendorStats(v: Vendor, bills: Bill[]) {
  const mine = vendorBills(v.id, bills);
  const open = mine.filter((b) => UNPAID_STATUSES.includes(b.status) || b.status === "draft");
  const paid = paidOf(mine);
  const days = paid.map((b) => diffDays(b.invoiceDate, b.payment.settledDate ?? b.payment.vendorArrivalDate));
  return {
    openTotal: sum(open.map((b) => b.total)),
    openCount: open.length,
    avgDaysToPay: days.length ? days.reduce((a, b) => a + b, 0) / days.length : null,
    spendLast30: sum(paid.filter((b) => (b.payment.settledDate ?? b.payment.payDate) >= addDays(TODAY, -30)).map((b) => b.total)),
  };
}

/** Monthly spend for the last `n` months: Aug onward from bills, earlier months from Sage Intacct history. */
export function vendorMonthlySpend(v: Vendor, bills: Bill[], n = 12): { month: string; amount: number }[] {
  const paid = paidOf(vendorBills(v.id, bills));
  const hist = historicalSpend(v);
  const r = mulberry32(Number(v.id.slice(2)) * 13 + 5);
  const createdMonth = v.createdAt.slice(0, 7);
  const histMonths = Array.from({ length: n }, (_, i) => addMonths(`${TODAY.slice(0, 7)}-01`, i - (n - 1)).slice(0, 7)).filter((m) => m < "2026-09" && m >= createdMonth);
  const weights = histMonths.map(() => 0.7 + r() * 0.6);
  const wsum = weights.reduce((a, b) => a + b, 0) || 1;
  // A rough share of lifetime history lands in the trailing year.
  const yearShare = Math.min(1, histMonths.length / Math.max(1, (2026 - Number(createdMonth.slice(0, 4))) * 12 + 7 - Number(createdMonth.slice(5, 7))));
  return Array.from({ length: n }, (_, i) => {
    const month = addMonths(`${TODAY.slice(0, 7)}-01`, i - (n - 1)).slice(0, 7);
    const fromBills = month >= "2026-08" ? sum(paid.filter((b) => (b.payment.settledDate ?? b.payment.payDate).startsWith(month)).map((b) => b.total)) : 0;
    const idx = histMonths.indexOf(month);
    // August straddles the start of seeded bill history, so it carries both.
    const fromHistory = idx === -1 ? 0 : Math.round(((hist * yearShare) * weights[idx]) / wsum) * (month === "2026-08" ? 0.5 : 1);
    return { month, amount: sum([fromBills, fromHistory]) };
  });
}

/** Days a vendor's net terms allow: "Net 30" → 30, "Due on receipt" → 0. */
export function netTermsDays(terms: Vendor["netTerms"]): number {
  const m = /(\d+)/.exec(terms);
  return m ? Number(m[1]) : 0;
}

/**
 * Days from invoice date to payment for a vendor's most recent paid bills,
 * oldest first: the same measure vendorStats averages.
 */
export function vendorDaysToPay(v: Vendor, bills: Bill[], n = 14): { billId: string; invoiceNumber: string; invoiceDate: ISODate; paidDate: ISODate; days: number; late: boolean }[] {
  const terms = netTermsDays(v.netTerms);
  return paidOf(vendorBills(v.id, bills))
    .map((b) => {
      const paidDate = b.payment.settledDate ?? b.payment.vendorArrivalDate;
      const days = diffDays(b.invoiceDate, paidDate);
      return { billId: b.id, invoiceNumber: b.invoiceNumber, invoiceDate: b.invoiceDate, paidDate, days, late: days > terms };
    })
    .sort((a, b) => a.invoiceDate.localeCompare(b.invoiceDate))
    .slice(-n);
}

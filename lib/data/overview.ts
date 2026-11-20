import type { Bill, CardTransaction, LedgerEntry, PropertyCode, VendorRequest } from "@/lib/types";
import { addDays, diffDays, startOfWeek, type ISODate } from "@/lib/dates";
import { TODAY } from "@/lib/seed/now";
import { billAmountInScope, billInScope, billsNeedingApprovalBy, sum } from "./bills";
import { txnMissing } from "./card";
import type { CashWeek } from "./cash";

// Facts behind the Overview page. Everything here is a selector over the
// existing seed and stores; nothing is estimated or ranked.

/** Ledger statuses that mean the money has left (or is leaving) the account. */
const PAID: LedgerEntry["status"][] = ["processing", "sent", "settled"];
/** The same kinds weeklyCashOut schedules: ACH bills, FlexPay repayments and card statement payments. */
const CASH_OUT_TYPES: LedgerEntry["type"][] = ["ach-bill-payment", "flexpay-repayment", "card-statement-payment"];

export type PaidWeek = { weekStart: ISODate; weekEnd: ISODate; paid: number; count: number };

/**
 * Money paid out in each of the `weeks` full weeks before the week of TODAY,
 * oldest first. Bill and FlexPay payments count their share in scope; card
 * statement payments are split by the property's share of card spend (as
 * weeklyCashOut does). FlexPay disbursements (Atmos paying the vendor) and
 * reimbursements are not counted, so past and future weeks measure the same thing.
 */
export function weeklyPaidOut(
  ledger: LedgerEntry[],
  bills: Bill[],
  scope: string | null,
  cardShare: Partial<Record<PropertyCode, number>> = {},
  weeks = 4,
  today: ISODate = TODAY
): PaidWeek[] {
  const byBill = new Map(bills.map((b) => [b.id, b]));
  const first = addDays(startOfWeek(today), -7 * weeks);
  const amountInScope = (e: LedgerEntry): number => {
    if (!scope) return e.amount;
    if (e.billId) {
      const b = byBill.get(e.billId);
      if (!b || !billInScope(b, scope)) return 0;
      return e.amount * (billAmountInScope(b, scope) / b.total);
    }
    if (e.type === "card-statement-payment") return e.amount * (cardShare[scope as PropertyCode] ?? 0);
    return 0;
  };
  return Array.from({ length: weeks }, (_, w) => {
    const weekStart = addDays(first, w * 7);
    const weekEnd = addDays(weekStart, 6);
    const mine = ledger.filter((e) => e.direction === "out" && CASH_OUT_TYPES.includes(e.type) && PAID.includes(e.status) && e.date >= weekStart && e.date <= weekEnd);
    const amounts = mine.map(amountInScope).filter((a) => a > 0);
    return { weekStart, weekEnd, paid: Math.round(sum(amounts) * 100) / 100, count: amounts.length };
  });
}

export type CashOutBar = { weekStart: ISODate; weekEnd: ISODate; amount: number; state: "past" | "current" | "future"; count?: number; parts?: { ach: number; flexpay: number; card: number } };

/** 4 past weeks paid, this week, and the next 5 weeks scheduled, in one series. */
export function cashOutSeries(past: PaidWeek[], ahead: CashWeek[]): CashOutBar[] {
  return [
    ...past.map((p) => ({ weekStart: p.weekStart, weekEnd: p.weekEnd, amount: p.paid, state: "past" as const, count: p.count })),
    ...ahead.map((w, i) => ({
      weekStart: w.weekStart,
      weekEnd: w.weekEnd,
      amount: w.cashOut,
      state: i === 0 ? ("current" as const) : ("future" as const),
      parts: { ach: w.ach, flexpay: w.flexpayRepayments, card: w.cardStatement },
    })),
  ];
}

export type WaitingItem = { key: "bills" | "vendors" | "card" | "drafts" | "failed"; title: string; count: number; amount: number | null; href: string };

/** What is waiting on the signed-in user, in the order the Overview lists it. */
export function waitingOnYou(input: { bills: Bill[]; requests: VendorRequest[]; txns: CardTransaction[]; userId: string; scope: string | null; monthStart: ISODate; today?: ISODate }): WaitingItem[] {
  const { bills, requests, txns, userId, scope, monthStart, today = TODAY } = input;
  const scoped = bills.filter((b) => billInScope(b, scope));
  const amount = (list: Bill[]) => Math.round(sum(list.map((b) => billAmountInScope(b, scope))) * 100) / 100;
  const forApproval = billsNeedingApprovalBy(scoped, userId);
  const drafts = scoped.filter((b) => b.status === "draft");
  const failed = scoped.filter((b) => b.status === "failed");
  // Receipts are the receipt agent's job ("Atmos is on it"); memos and coding need a person.
  const missing = txns.filter((t) => (!scope || t.propertyCode === scope) && t.date >= monthStart && t.date <= today && txnMissing(t).some((m) => m !== "receipt"));
  const vendors = requests.filter((r) => r.status === "pending");
  return [
    { key: "bills", title: "Invoices for approval", count: forApproval.length, amount: amount(forApproval), href: "/billpay/approvals" },
    { key: "vendors", title: "Vendors for approval", count: vendors.length, amount: null, href: "/billpay/vendors/approvals" },
    { key: "card", title: "Card transactions missing items", count: missing.length, amount: Math.round(sum(missing.map((t) => t.amount)) * 100) / 100, href: "/card/transactions?tab=missing" },
    { key: "drafts", title: "Invoice drafts", count: drafts.length, amount: amount(drafts), href: "/billpay/drafts" },
    // Shown only when a payment has actually failed.
    ...(failed.length ? [{ key: "failed" as const, title: "Failed payments", count: failed.length, amount: amount(failed), href: "/billpay/payments-out?tab=failed" }] : []),
  ];
}

/** Monday of the week before TODAY's week. */
export function lastMonday(today: ISODate = TODAY): ISODate {
  return addDays(startOfWeek(today), -7);
}

/** Whole days from TODAY to a date. */
export function daysUntil(date: ISODate, today: ISODate = TODAY): number {
  return diffDays(today, date);
}

/** Daily spend as dot columns: actual days, then the rest of the month at the projected daily pace. */
export function spendDots(daily: number[], projectedTotal: number, daysInMonth: number, perDot: number): { day: number; dots: number; projected: boolean; amount: number }[] {
  const actual = sum(daily);
  const remainingDays = daysInMonth - daily.length;
  const perDay = remainingDays > 0 ? Math.max(0, projectedTotal - actual) / remainingDays : 0;
  return Array.from({ length: daysInMonth }, (_, i) => {
    const projected = i >= daily.length;
    const amount = projected ? perDay : daily[i];
    return { day: i + 1, dots: Math.round(amount / perDot), projected, amount };
  });
}

/** A round amount per dot so the tallest column has about `target` dots. */
export function niceDotUnit(max: number, target = 10): number {
  if (max <= 0) return 1;
  const raw = max / target;
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].find((m) => m * pow >= raw) ?? 10;
  return step * pow;
}

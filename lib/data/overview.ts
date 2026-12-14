import type { Bill, CardTransaction, LedgerEntry, PropertyCode, RecurringItem, Vendor, VendorRequest } from "@/lib/types";
import { addDays, addMonths, diffDays, startOfMonth, startOfWeek, type ISODate } from "@/lib/dates";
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

export type WaitingItem = {
  key: "bills" | "vendors" | "card" | "drafts" | "failed" | "overdue" | `due:${string}`;
  title: string;
  count: number;
  amount: number | null;
  href: string;
  /** A dated item from Coming up whose day has arrived. */
  dueToday?: boolean;
};

/** Invoices nobody has scheduled yet: still waiting on approval, edits or a draft. */
const UNSCHEDULED: Bill["status"][] = ["needs-approval", "sent-back", "draft"];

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
  // Past their due date and still not scheduled to be paid.
  const overdue = scoped.filter((b) => UNSCHEDULED.includes(b.status) && b.dueDate < today);
  return [
    ...(overdue.length ? [{ key: "overdue" as const, title: "Overdue invoices", count: overdue.length, amount: amount(overdue), href: "/billpay/approvals" }] : []),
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

export type SincePeriod = "day" | "week" | "month";
export const SINCE_PERIODS: SincePeriod[] = ["day", "week", "month"];

/** Where "Since last day / week / month" starts: yesterday, last Monday, or the 1st of last month. */
export function sinceStart(period: SincePeriod, today: ISODate = TODAY): ISODate {
  if (period === "day") return addDays(today, -1);
  if (period === "month") return addMonths(startOfMonth(today), -1);
  return lastMonday(today);
}

export type ComingItem = {
  id: string;
  kind: "invoice" | "payment" | "statement" | "card-payment" | "recurring";
  date: ISODate;
  title: string;
  amount: number | null;
  href: string;
};

/**
 * Dated things from the rest of the app, from today to `horizonDays` ahead, soonest first:
 * invoices coming due that nobody has scheduled, invoice payments going out, the card
 * statement closing, the card payment, and recurring card charges.
 */
export function comingUp(input: {
  bills: Bill[];
  vendors: Vendor[];
  recurring: RecurringItem[];
  card: { amount: number; closesOn: ISODate; paysOn: ISODate; autopay: boolean };
  scope: string | null;
  today?: ISODate;
  horizonDays?: number;
}): ComingItem[] {
  const { bills, vendors, recurring, card, scope, today = TODAY, horizonDays = 14 } = input;
  const end = addDays(today, horizonDays);
  const inWindow = (d: ISODate) => d >= today && d <= end;
  const vendorName = (b: Bill) => vendors.find((v) => v.id === b.vendorId)?.name ?? b.invoiceNumber;
  const items: ComingItem[] = [];

  for (const b of bills) {
    if (!billInScope(b, scope)) continue;
    const amt = Math.round(billAmountInScope(b, scope) * 100) / 100;
    if (UNSCHEDULED.includes(b.status) && inWindow(b.dueDate)) {
      items.push({ id: `invoice:${b.id}`, kind: "invoice", date: b.dueDate, title: `Invoice due · ${vendorName(b)}`, amount: amt, href: `/billpay/bills/${b.id}` });
    } else if (b.status === "scheduled" && inWindow(b.payment.payDate)) {
      items.push({ id: `payment:${b.id}`, kind: "payment", date: b.payment.payDate, title: `Payment to ${vendorName(b)}`, amount: amt, href: `/billpay/bills/${b.id}` });
    }
  }

  if (inWindow(card.closesOn)) items.push({ id: "statement", kind: "statement", date: card.closesOn, title: "Card statement closes", amount: card.amount, href: "/card/statements" });
  if (inWindow(card.paysOn)) items.push({ id: "card-payment", kind: "card-payment", date: card.paysOn, title: card.autopay ? "Card autopay" : "Card payment due", amount: card.amount, href: "/payments/new" });

  for (const r of recurring) {
    if (r.status !== "active" || !inWindow(r.nextExpected.date)) continue;
    const split = scope ? r.allocation?.splits.find((s) => s.propertyCode === scope) : undefined;
    if (scope && r.propertyCode !== scope && !split) continue;
    const amt = split ? Math.round(r.nextExpected.amount * (split.amount / Math.max(1, r.allocation!.splits.reduce((t, s) => t + s.amount, 0))) * 100) / 100 : r.nextExpected.amount;
    items.push({ id: `recurring:${r.id}`, kind: "recurring", date: r.nextExpected.date, title: `Recurring charge · ${r.name}`, amount: amt, href: "/expenses/recurring" });
  }

  // Several of the same kind on one day become one row ("14 invoice payments going out"),
  // so a busy payment run doesn't bury the card statement or a one-off invoice.
  const GROUP: Partial<Record<ComingItem["kind"], { one: string; many: string; href: string }>> = {
    invoice: { one: "invoice due", many: "invoices due", href: "/billpay/approvals" },
    payment: { one: "invoice payment going out", many: "invoice payments going out", href: "/billpay/payments-out" },
    recurring: { one: "recurring charge", many: "recurring charges", href: "/expenses/recurring" },
  };
  const byKey = new Map<string, ComingItem[]>();
  for (const i of items) {
    const key = `${i.kind}|${i.date}`;
    byKey.set(key, [...(byKey.get(key) ?? []), i]);
  }
  const grouped: ComingItem[] = [];
  for (const [key, list] of byKey) {
    const g = GROUP[list[0].kind];
    if (list.length === 1 || !g) {
      grouped.push(...list);
      continue;
    }
    const total = Math.round(sum(list.map((i) => i.amount ?? 0)) * 100) / 100;
    grouped.push({ id: `group:${key}`, kind: list[0].kind, date: list[0].date, title: `${list.length} ${g.many}`, amount: total, href: g.href });
  }

  return grouped.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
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

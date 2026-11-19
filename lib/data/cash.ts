import type { Bill, FlexPayLoan, PropertyCode } from "@/lib/types";
import { addDays, startOfWeek, type ISODate } from "@/lib/dates";
import { TODAY } from "@/lib/seed/now";
import { PROPERTIES } from "./properties";
import { billAmountInScope, billInScope, sum } from "./bills";

/** Coverage below this is shown in orange (needs attention). */
export const COVERAGE_THRESHOLD = 2.0;

export type CashWeek = {
  weekStart: ISODate;
  weekEnd: ISODate;
  ach: number;
  flexpayRepayments: number;
  cardStatement: number;
  cashOut: number;
  revenueOnBooks: number;
  coverage: number;
};

/** ACH bill payments still to go out (scheduled, processing, or waiting on approval at their planned pay date). */
function achOutflows(bills: Bill[], scope: string | null): { date: ISODate; amount: number }[] {
  return bills
    .filter((b) => b.payment.method === "ach" && ["scheduled", "needs-approval"].includes(b.status) && billInScope(b, scope))
    .map((b) => ({ date: b.payment.payDate, amount: billAmountInScope(b, scope) }));
}

/** FlexPay repayments count when you repay them, not when the vendor is paid. */
function flexOutflows(bills: Bill[], loans: FlexPayLoan[], scope: string | null): { date: ISODate; amount: number }[] {
  const out: { date: ISODate; amount: number }[] = [];
  const byBill = new Map(bills.map((b) => [b.id, b]));
  for (const l of loans) {
    if (l.status === "repaid") continue;
    const b = byBill.get(l.billId);
    if (!b || !billInScope(b, scope)) continue;
    const share = scope ? billAmountInScope(b, scope) / b.total : 1;
    out.push({ date: l.status === "overdue" ? TODAY : l.repayDate, amount: l.totalRepay * share });
  }
  // FlexPay bills awaiting approval repay on their quoted date.
  for (const b of bills) {
    if (b.status !== "needs-approval" || !b.payment.flexpay || !billInScope(b, scope)) continue;
    const share = scope ? billAmountInScope(b, scope) / b.total : 1;
    out.push({ date: b.payment.flexpay.repayDate, amount: b.payment.flexpay.totalRepay * share });
  }
  return out;
}

function inWeek(date: ISODate, start: ISODate): boolean {
  return date >= start && date <= addDays(start, 6);
}

export function revenueOnBooksForWeek(weekIndex: number, scope: string | null): number {
  const props = scope ? PROPERTIES.filter((p) => p.code === scope) : PROPERTIES;
  return props.reduce((s, p) => s + (p.revenueOnBooksByWeek[weekIndex] ?? 0), 0);
}

/**
 * Weekly cash out vs revenue on the books, starting the week of TODAY.
 * Card statement payments are company-wide; with a property scope they are
 * split by that property's share of card spend.
 */
export function weeklyCashOut(bills: Bill[], loans: FlexPayLoan[], card: { amount: number; dueDate: ISODate; shareByProperty: Partial<Record<PropertyCode, number>> }, scope: string | null, weeks = 6): CashWeek[] {
  const first = startOfWeek(TODAY);
  const ach = achOutflows(bills, scope);
  const flex = flexOutflows(bills, loans, scope);
  const cardAmount = scope ? card.amount * (card.shareByProperty[scope as PropertyCode] ?? 0) : card.amount;
  return Array.from({ length: weeks }, (_, w) => {
    const weekStart = addDays(first, w * 7);
    const a = sum(ach.filter((x) => inWeek(x.date, weekStart)).map((x) => x.amount));
    const f = sum(flex.filter((x) => inWeek(x.date, weekStart)).map((x) => x.amount));
    const c = inWeek(card.dueDate, weekStart) ? Math.round(cardAmount * 100) / 100 : 0;
    const cashOut = sum([a, f, c]);
    const revenueOnBooks = revenueOnBooksForWeek(w, scope);
    return { weekStart, weekEnd: addDays(weekStart, 6), ach: a, flexpayRepayments: f, cardStatement: c, cashOut, revenueOnBooks, coverage: cashOut > 0 ? revenueOnBooks / cashOut : Infinity };
  });
}

import type { Bill, FlexPayLoan, PropertyCode, Vendor } from "@/lib/types";
import { addDays, startOfWeek, type ISODate } from "@/lib/dates";
import { TODAY } from "@/lib/seed/now";
import { resolvePayingAccountId } from "@/lib/logic/routing";
import { fromCents, toCents } from "@/lib/logic/money";
import { billAmountInScope, billInScope, sum } from "./bills";
import { isStatementLoan, statementLoanOwner } from "./flexpay";
import { splitStatement } from "./repayments";

// Cash out, built once (Update 5 §1). Every view that shows money leaving the
// accounts (Overview "Cash out, by week", Payments Out tiles and weekly chart,
// the by-property table, property Cash tabs) reads these flows, so they agree.

export type CashOutKind = "ach" | "flexpay" | "card";
export type Owner = PropertyCode | "GROUP";

/** One payment leaving an account: who pays it (the Operating account owner) and each property's share (allocated invoices). */
export type CashOutFlow = { date: ISODate; amount: number; kind: CashOutKind; owner: Owner; payee: string; billId?: string; loanId?: string; shares?: Partial<Record<PropertyCode, number>> };

export type CardDue = { amount: number; dueDate: ISODate; shareByProperty: Partial<Record<PropertyCode, number>> };

function ownerOfAccount(id: string): Owner {
  return id.replace(/^VA-(OP|RS|PR)-/, "") as Owner;
}

/** Each property's share of an allocated bill's amount, to the cent. */
function sharesOf(bill: Bill, amount: number): Partial<Record<PropertyCode, number>> | undefined {
  if (!bill.allocation || bill.allocation.splits.length <= 1) return undefined;
  const out: Partial<Record<PropertyCode, number>> = {};
  let left = toCents(amount);
  bill.allocation.splits.forEach((s, i) => {
    const cents = i === bill.allocation!.splits.length - 1 ? left : Math.round(toCents(amount) * s.percent);
    left -= cents;
    out[s.propertyCode] = fromCents(cents);
  });
  return out;
}

/**
 * Every payment still to leave the accounts: ACH invoices (scheduled, or
 * waiting on approval at their planned pay date), FlexPay repayments (when
 * you repay, not when the vendor is paid) and the card statement (on the day
 * it is paid, split by each property's share of card spend).
 */
export function cashOutFlows(bills: Bill[], loans: FlexPayLoan[], card: CardDue, vendors: Pick<Vendor, "id" | "name">[] = []): CashOutFlow[] {
  const out: CashOutFlow[] = [];
  const name = (id: string | null) => vendors.find((v) => v.id === id)?.name ?? "Vendor";
  for (const b of bills) {
    if (b.payment.method !== "ach" || !["scheduled", "needs-approval"].includes(b.status)) continue;
    out.push({ date: b.payment.payDate, amount: b.total, kind: "ach", owner: ownerOfAccount(resolvePayingAccountId(b)), payee: name(b.vendorId), billId: b.id, shares: sharesOf(b, b.total) });
  }
  const byBill = new Map(bills.map((b) => [b.id, b]));
  for (const l of loans) {
    if (l.status === "repaid") continue;
    const date = l.status === "overdue" ? TODAY : l.repayDate;
    if (isStatementLoan(l)) {
      out.push({ date, amount: l.totalRepay, kind: "flexpay", owner: statementLoanOwner(l), payee: "ΛTMOS · FlexPay repayment", loanId: l.id });
      continue;
    }
    const b = byBill.get(l.billId);
    if (!b) continue;
    out.push({ date, amount: l.totalRepay, kind: "flexpay", owner: ownerOfAccount(l.repaymentAccountId), payee: `ΛTMOS · FlexPay ${name(b.vendorId)}`, billId: b.id, loanId: l.id, shares: sharesOf(b, l.totalRepay) });
  }
  // FlexPay bills awaiting approval repay on their quoted date.
  for (const b of bills) {
    if (b.status !== "needs-approval" || !b.payment.flexpay) continue;
    out.push({ date: b.payment.flexpay.repayDate, amount: b.payment.flexpay.totalRepay, kind: "flexpay", owner: ownerOfAccount(resolvePayingAccountId(b)), payee: `ΛTMOS · FlexPay ${name(b.vendorId)}`, billId: b.id, shares: sharesOf(b, b.payment.flexpay.totalRepay) });
  }
  if (card.amount > 0)
    for (const s of splitStatement(card.amount, card.shareByProperty)) out.push({ date: card.dueDate, amount: s.amount, kind: "card", owner: s.owner, payee: "ΛTMOS · card statement" });
  return out.sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount);
}

/** A flow's amount at a property scope: its share when allocated, all of it when that property pays it. */
export function flowInScope(f: CashOutFlow, scope: string | null): number {
  if (!scope) return f.amount;
  if (f.shares) return f.shares[scope as PropertyCode] ?? 0;
  return f.owner === scope ? f.amount : 0;
}

export type CashWeek = {
  weekStart: ISODate;
  weekEnd: ISODate;
  ach: number;
  flexpayRepayments: number;
  cardStatement: number;
  cashOut: number;
};

const sumCents = (xs: number[]) => fromCents(xs.reduce((s, x) => s + toCents(x), 0));

/**
 * Weekly cash out, starting the week of TODAY. With a property scope,
 * allocated invoices count by that property's share and the card statement by
 * its share of card spend.
 */
export function weeklyCashOut(bills: Bill[], loans: FlexPayLoan[], card: CardDue, scope: string | null, weeks = 6): CashWeek[] {
  const flows = cashOutFlows(bills, loans, card);
  const first = startOfWeek(TODAY);
  return Array.from({ length: weeks }, (_, w) => {
    const weekStart = addDays(first, w * 7);
    const weekEnd = addDays(weekStart, 6);
    const inWeek = flows.filter((f) => f.date >= weekStart && f.date <= weekEnd);
    const part = (k: CashOutKind) => sumCents(inWeek.filter((f) => f.kind === k).map((f) => flowInScope(f, scope)));
    const a = part("ach");
    const f = part("flexpay");
    const c = part("card");
    return { weekStart, weekEnd, ach: a, flexpayRepayments: f, cardStatement: c, cashOut: sumCents([a, f, c]) };
  });
}

export type OwnerCashOut = {
  owner: Owner;
  ach: number;
  card: number;
  flexpay: number;
  total: number;
  weeks: CashWeek[];
  next: CashOutFlow[];
};

/**
 * Cash out of each Operating account over the next `weeks` weeks (from the
 * week of TODAY), by the account that pays it: the 12 properties and Group.
 * The rows sum to the unscoped weeklyCashOut over the same weeks.
 */
export function cashOutByOwner(flows: CashOutFlow[], owners: Owner[], weeks = 4): OwnerCashOut[] {
  const first = startOfWeek(TODAY);
  const end = addDays(first, weeks * 7 - 1);
  return owners.map((owner) => {
    const mine = flows.filter((f) => f.owner === owner && f.date >= first && f.date <= end);
    const by = (k: CashOutKind) => sumCents(mine.filter((f) => f.kind === k).map((f) => f.amount));
    const w = Array.from({ length: weeks }, (_, i) => {
      const weekStart = addDays(first, i * 7);
      const weekEnd = addDays(weekStart, 6);
      const inWeek = mine.filter((f) => f.date >= weekStart && f.date <= weekEnd);
      const part = (k: CashOutKind) => sumCents(inWeek.filter((f) => f.kind === k).map((f) => f.amount));
      const a = part("ach");
      const fl = part("flexpay");
      const c = part("card");
      return { weekStart, weekEnd, ach: a, flexpayRepayments: fl, cardStatement: c, cashOut: sumCents([a, fl, c]) };
    });
    const ach = by("ach");
    const card = by("card");
    const flexpay = by("flexpay");
    const next = flows.filter((f) => f.owner === owner && f.date >= TODAY).slice(0, 5);
    return { owner, ach, card, flexpay, total: sumCents([ach, card, flexpay]), weeks: w, next };
  });
}

/** Kept for callers that filter bills by scope directly. */
export { billAmountInScope, billInScope, sum };

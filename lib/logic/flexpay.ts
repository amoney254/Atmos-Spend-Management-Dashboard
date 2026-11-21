import { FLEXPAY_LIMIT, FLEXPAY_RATES } from "@/lib/config/credit";
import { addDays, type ISODate } from "@/lib/dates";
import type { Bill, FlexPayLoan, FlexPayQuote, FlexPayTerm, PaymentMethod, Vendor } from "@/lib/types";
import { achArrivalDate, nextBusinessDay } from "./business-days";
import { fromCents, toCents } from "./money";

/** Fee rate as integer hundredths of a basis point, so fee math stays on integers. */
function rateUnits(rate: number): number {
  return Math.round(rate * 1_000_000);
}

/** amount × rate, rounded half-up to the cent, computed on integer cents. */
export function flexPayFee(amount: number, rate: number): number {
  const units = rateUnits(rate);
  const cents = toCents(amount);
  // cents × units / 1,000,000, half-up.
  const feeCents = Math.floor((cents * units + 500_000) / 1_000_000);
  return fromCents(feeCents);
}

/**
 * The one helper for FlexPay pricing and dates. Atmos pays the vendor in
 * full on `payDate`; the hotel repays amount + fee on the repay date, which
 * is payDate + term calendar days rolled forward to a business day. Moving
 * the date never changes the fee.
 */
export function computeFlexPay(amount: number, term: FlexPayTerm, payDate: ISODate): FlexPayQuote {
  const rate = FLEXPAY_RATES[term];
  const fee = flexPayFee(amount, rate);
  const totalRepay = fromCents(toCents(amount) + toCents(fee));
  const repayDate = nextBusinessDay(addDays(payDate, term));
  return { term, rate, fee, totalRepay, repayDate };
}

/** The vendor receives the full bill amount two business days after the pay date. */
export function vendorArrivalDate(payDate: ISODate): ISODate {
  return achArrivalDate(payDate);
}

export function termOf(method: PaymentMethod): FlexPayTerm | null {
  return method === "flexpay30" ? 30 : method === "flexpay60" ? 60 : null;
}

export function isFlexPay(method: PaymentMethod): boolean {
  return method !== "ach";
}

/** Loans that count against the FlexPay limit. */
export function isOutstanding(loan: Pick<FlexPayLoan, "status">): boolean {
  return loan.status === "scheduled" || loan.status === "active" || loan.status === "overdue";
}

export function flexPayOutstanding(loans: Pick<FlexPayLoan, "status" | "totalRepay">[]): number {
  return fromCents(loans.filter(isOutstanding).reduce((s, l) => s + toCents(l.totalRepay), 0));
}

/** FLEXPAY_LIMIT − sum of totalRepay on scheduled, active and overdue loans. */
export function flexPayAvailable(loans: Pick<FlexPayLoan, "status" | "totalRepay">[]): number {
  return fromCents(toCents(FLEXPAY_LIMIT) - toCents(flexPayOutstanding(loans)));
}

export type FlexPayAvailability = { available: true } | { available: false; reason: string };

/** A property's FlexPay room: its sub-limit less its open FlexPay balance. */
export type PropertyFlexPayRoom = { name: string; available: number; /** The bill's amount at this property (its share when allocated). */ amount: number; /** Already counted in `available` when this bill is itself open. */ ownOutstanding?: number };

/**
 * Whether a FlexPay term can be chosen for a bill. Unavailable when the bill
 * exceeds its property's FlexPay available or the group's, the vendor has changed bank details or is
 * pending approval, or the bill is flagged as a possible duplicate.
 */
export function flexPayAvailability(
  bill: Pick<Bill, "total" | "flags">,
  vendor: Pick<Vendor, "status"> | null,
  available: number,
  /** The repayment already counted in `available` when this bill is itself an outstanding loan. */
  ownOutstanding = 0,
  /** Each property the bill belongs to, with its FlexPay room under the property sub-limit. */
  properties: PropertyFlexPayRoom[] = []
): FlexPayAvailability {
  if (bill.flags.includes("possible-duplicate")) return { available: false, reason: "Unavailable while the invoice is flagged as a possible duplicate." };
  if (bill.flags.includes("bank-details-changed")) return { available: false, reason: "Unavailable while the vendor's bank details change is pending approval." };
  if (vendor?.status === "pending-approval") return { available: false, reason: "Unavailable until the vendor is approved." };
  const limit = fromCents(toCents(available) + toCents(ownOutstanding));
  for (const p of properties) {
    const room = fromCents(toCents(p.available) + toCents(p.ownOutstanding ?? 0));
    if (p.amount > room) return { available: false, reason: `Invoice exceeds ${p.name} FlexPay available of ${formatUsd(room)}.` };
  }
  if (bill.total > limit) return { available: false, reason: `Invoice exceeds group FlexPay available of ${formatUsd(limit)}.` };
  return { available: true };
}

function formatUsd(v: number): string {
  return `$${new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v)}`;
}

export type StatementFlexPayQuote = { term: FlexPayTerm; rate: number; payDate: ISODate; repayDate: ISODate; amount: number; fee: number; totalRepay: number; shares: { owner: string; amount: number; fee: number; totalRepay: number }[] };

/**
 * FlexPay on a card statement (Make a Payment): ΛTMOS pays the statement on
 * its due date and the hotel repays 30 or 60 days from that date, plus a fee
 * of exactly 1.57% or 3.15% of the financed amount. The fee is split across
 * the property shares to the cent (the last share takes the rounding).
 */
export function statementFlexPayQuote(shares: { owner: string; amount: number }[], term: FlexPayTerm, dueDate: ISODate): StatementFlexPayQuote {
  const amount = fromCents(shares.reduce((s, x) => s + toCents(x.amount), 0));
  const q = computeFlexPay(amount, term, dueDate);
  const totalFee = toCents(q.fee);
  let left = totalFee;
  const out = shares.map((sh, i) => {
    const fee = i === shares.length - 1 ? left : Math.round((totalFee * toCents(sh.amount)) / Math.max(1, toCents(amount)));
    left -= fee;
    return { owner: sh.owner, amount: sh.amount, fee: fromCents(fee), totalRepay: fromCents(toCents(sh.amount) + fee) };
  });
  return { term, rate: q.rate, payDate: dueDate, repayDate: q.repayDate, amount, fee: q.fee, totalRepay: q.totalRepay, shares: out };
}

/** FlexPay can pay a statement only up to what is available under the FlexPay limit; otherwise the reason is "$X available". */
export function statementFlexPayAvailability(amount: number, available: number): { ok: true } | { ok: false; reason: string } {
  if (amount <= 0) return { ok: false, reason: "Choose an amount" };
  if (amount > available) return { ok: false, reason: `${formatUsd(available)} available` };
  return { ok: true };
}

import type { RecurringCharge, RecurringFrequency, RecurringItem } from "@/lib/types";
import { addDays, addMonths, type ISODate } from "@/lib/dates";
import { fromCents, toCents } from "@/lib/logic/money";

// Facts about recurring items: charges per year, run rate, price changes and
// missed charges. Pure functions over an item's charges.

export const CHARGES_PER_YEAR: Record<RecurringFrequency, number> = { weekly: 52, monthly: 12, quarterly: 4, annual: 1 };
export const FREQUENCY_LABEL: Record<RecurringFrequency, string> = { weekly: "Weekly", monthly: "Monthly", quarterly: "Quarterly", annual: "Annual" };
/** A fixed item's latest charge differing from the one before by more than this is a price change. */
export const PRICE_CHANGE_THRESHOLD = 0.05;
/** A fixed item with no charge this many days after its expected date has missed it. */
export const MISSED_GRACE_DAYS = 5;

export function advance(date: ISODate, frequency: RecurringFrequency): ISODate {
  switch (frequency) {
    case "weekly":
      return addDays(date, 7);
    case "monthly":
      return addMonths(date, 1);
    case "quarterly":
      return addMonths(date, 3);
    case "annual":
      return addMonths(date, 12);
  }
}

/** Typical amount × charges a year. */
export function annualRunRate(item: Pick<RecurringItem, "typicalAmount" | "frequency">): number {
  return fromCents(toCents(item.typicalAmount) * CHARGES_PER_YEAR[item.frequency]);
}

/** Sum of annual run rates over active items. */
export function runRate(items: Pick<RecurringItem, "typicalAmount" | "frequency" | "status">[]): number {
  return fromCents(items.filter((i) => i.status === "active").reduce((s, i) => s + toCents(annualRunRate(i)), 0));
}

/** The latest charge against the one before it, when a fixed item's amount moved by more than 5%. */
export function priceChangeOf(charges: Pick<RecurringCharge, "date" | "amount">[], amountType: "fixed" | "variable"): RecurringItem["priceChange"] {
  if (amountType !== "fixed" || charges.length < 2) return undefined;
  const sorted = [...charges].sort((a, b) => a.date.localeCompare(b.date));
  const last = sorted[sorted.length - 1];
  const prev = sorted[sorted.length - 2];
  if (Math.abs(last.amount - prev.amount) <= prev.amount * PRICE_CHANGE_THRESHOLD) return undefined;
  return { from: prev.amount, to: last.amount, date: last.date };
}

/** The expected date a fixed item missed: no charge within 5 days after it. */
export function missedChargeOf(lastChargeDate: ISODate, frequency: RecurringFrequency, amountType: "fixed" | "variable", today: ISODate): RecurringItem["missedCharge"] {
  if (amountType !== "fixed") return undefined;
  const expected = advance(lastChargeDate, frequency);
  return addDays(expected, MISSED_GRACE_DAYS) < today ? { expectedDate: expected } : undefined;
}

/** The first expected date on or after today. */
export function nextExpectedDate(lastChargeDate: ISODate, frequency: RecurringFrequency, today: ISODate): ISODate {
  let d = advance(lastChargeDate, frequency);
  while (d < today) d = advance(d, frequency);
  return d;
}

/** Expected charges from `from` through `to`, starting at the item's next expected date. */
export function occurrencesBetween(item: Pick<RecurringItem, "nextExpected" | "frequency" | "status" | "endedOn">, from: ISODate, to: ISODate): ISODate[] {
  if (item.status !== "active") return [];
  const out: ISODate[] = [];
  for (let d = item.nextExpected.date; d <= to; d = advance(d, item.frequency)) if (d >= from) out.push(d);
  return out;
}

export function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  if (!s.length) return 0;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : fromCents(Math.round((toCents(s[m - 1]) + toCents(s[m])) / 2));
}

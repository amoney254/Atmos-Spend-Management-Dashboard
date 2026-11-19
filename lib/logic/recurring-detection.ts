import type { RecurringFrequency } from "@/lib/types";
import { diffDays, type ISODate } from "@/lib/dates";

// Finds recurring charges on physical cards: the same merchant on the same
// card, at least three charges, every interval within ±3 days of a week,
// month, quarter or year. Amounts within ±10% of each other make the item
// fixed; otherwise it is variable and the interval alone qualifies it.

export const PERIOD_DAYS: Record<RecurringFrequency, number> = { weekly: 7, monthly: 30, quarterly: 91, annual: 365 };
export const INTERVAL_TOLERANCE_DAYS = 3;
export const AMOUNT_TOLERANCE = 0.1;
export const MIN_CHARGES = 3;

export type ChargeLike = { id: string; merchant: string; cardId: string; date: ISODate; amount: number; status: string };
export type DetectedRecurring<T extends ChargeLike = ChargeLike> = { key: string; merchant: string; cardId: string; frequency: RecurringFrequency; amountType: "fixed" | "variable"; charges: T[] };

export const recurringKey = (merchant: string, cardId: string) => `${cardId}::${merchant}`;

function frequencyOf(intervals: number[]): RecurringFrequency | null {
  for (const [frequency, days] of Object.entries(PERIOD_DAYS) as [RecurringFrequency, number][]) {
    if (intervals.every((d) => Math.abs(d - days) <= INTERVAL_TOLERANCE_DAYS)) return frequency;
  }
  return null;
}

/** Whether every amount is within ±10% of the median. */
export function isFixedAmount(amounts: number[]): boolean {
  const sorted = [...amounts].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  return amounts.every((a) => Math.abs(a - median) <= median * AMOUNT_TOLERANCE);
}

/**
 * Recurring merchants on physical cards. Virtual cards (ids starting "VC-")
 * and declined charges are left out; `exclude` holds keys someone marked
 * "Not recurring".
 */
export function detectRecurring<T extends ChargeLike>(transactions: T[], opts: { exclude?: Set<string> } = {}): DetectedRecurring<T>[] {
  const groups = new Map<string, T[]>();
  for (const t of transactions) {
    if (t.cardId.startsWith("VC-") || t.status === "declined") continue;
    const key = recurringKey(t.merchant, t.cardId);
    if (opts.exclude?.has(key)) continue;
    groups.set(key, [...(groups.get(key) ?? []), t]);
  }
  const out: DetectedRecurring<T>[] = [];
  for (const [key, list] of groups) {
    if (list.length < MIN_CHARGES) continue;
    const charges = [...list].sort((a, b) => a.date.localeCompare(b.date));
    const intervals = charges.slice(1).map((c, i) => diffDays(charges[i].date, c.date));
    const frequency = frequencyOf(intervals);
    if (!frequency) continue;
    out.push({ key, merchant: charges[0].merchant, cardId: charges[0].cardId, frequency, amountType: isFixedAmount(charges.map((c) => c.amount)) ? "fixed" : "variable", charges });
  }
  return out.sort((a, b) => a.merchant.localeCompare(b.merchant));
}

import type { AllocationRule, AllocationSplit, Property, PropertyCode } from "@/lib/types";
import { fromCents, toCents } from "./money";

/**
 * Largest-remainder apportionment of an integer `total` across `weights`.
 * The parts always sum to exactly `total`.
 */
export function largestRemainder(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (weights.length === 0) return [];
  if (sum <= 0) return largestRemainder(total, weights.map(() => 1));
  const raw = weights.map((w) => (total * w) / sum);
  const floors = raw.map(Math.floor);
  let left = total - floors.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => ({ i, rem: r - Math.floor(r) })).sort((a, b) => b.rem - a.rem || a.i - b.i);
  for (const { i } of order) {
    if (left <= 0) break;
    floors[i] += 1;
    left -= 1;
  }
  return floors;
}

export function weightFor(rule: Exclude<AllocationRule, "custom">, p: Property): number {
  switch (rule) {
    case "occupied-room-nights":
      // Last closed month, from Sage Intacct statistical accounts.
      return p.occupiedRoomNightsClosedMonth;
    case "rooms":
      return p.rooms;
    case "headcount":
      return p.headcount;
    case "equal":
      return 1;
  }
}

/** Splits from integer cents and percent hundredths. */
function toSplits(codes: PropertyCode[], percentHundredths: number[], amountCents: number[]): AllocationSplit[] {
  return codes.map((propertyCode, i) => ({ propertyCode, percent: percentHundredths[i] / 100, amount: fromCents(amountCents[i]) }));
}

/**
 * Per-property splits for a rule-based allocation. Percents (2 decimals) sum
 * to exactly 100 and amounts sum to exactly the total, both by largest
 * remainder.
 */
export function allocate(total: number, rule: Exclude<AllocationRule, "custom">, scope: Property[]): AllocationSplit[] {
  const weights = scope.map((p) => weightFor(rule, p));
  const pct = largestRemainder(10_000, weights);
  const cents = largestRemainder(toCents(total), weights);
  return toSplits(
    scope.map((p) => p.code),
    pct,
    cents
  );
}

/** Amounts for user-entered percents; amounts sum exactly to the total. */
export function allocateCustom(total: number, percents: { propertyCode: PropertyCode; percent: number }[]): AllocationSplit[] {
  const weights = percents.map((p) => Math.max(0, p.percent));
  const cents = largestRemainder(toCents(total), weights);
  return percents.map((p, i) => ({ propertyCode: p.propertyCode, percent: p.percent, amount: fromCents(cents[i]) }));
}

export function percentTotal(splits: { percent: number }[]): number {
  return Math.round(splits.reduce((s, x) => s + Math.round(x.percent * 100), 0)) / 100;
}

/** Custom splits must sum to exactly 100.00% before the bill can be approved. */
export function customSplitsValid(splits: { percent: number }[]): boolean {
  return splits.length > 0 && splits.every((s) => s.percent >= 0) && Math.round(percentTotal(splits) * 100) === 10_000;
}

export const ALLOCATION_RULE_LABEL: Record<AllocationRule, string> = {
  "occupied-room-nights": "Occupied room nights, MTD",
  rooms: "Rooms",
  headcount: "Headcount",
  equal: "Equal split",
  custom: "Custom",
};

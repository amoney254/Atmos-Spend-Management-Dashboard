import { describe, expect, it } from "vitest";
import { allocate, allocateCustom, customSplitsValid, percentTotal } from "@/lib/logic/allocation";
import { toCents } from "@/lib/logic/money";
import { PROPERTIES } from "@/lib/seed/properties";

const TOTALS = [22_316.75, 6_180.3, 0.07, 1_000_000.01, 333.33];

describe("allocate", () => {
  it.each(["occupied-room-nights", "rooms", "headcount", "equal"] as const)("splits cents exactly for %s", (rule) => {
    for (const total of TOTALS) {
      const splits = allocate(total, rule, PROPERTIES);
      expect(splits).toHaveLength(12);
      expect(splits.reduce((s, x) => s + toCents(x.amount), 0)).toBe(toCents(total));
      expect(Math.round(splits.reduce((s, x) => s + x.percent * 100, 0))).toBe(10_000);
    }
  });

  it("weights by occupied room nights", () => {
    const splits = allocate(10_000, "occupied-room-nights", PROPERTIES);
    const biggest = [...PROPERTIES].sort((a, b) => b.occupiedRoomNightsClosedMonth - a.occupiedRoomNightsClosedMonth)[0];
    expect(splits.find((s) => s.propertyCode === biggest.code)!.amount).toBe(Math.max(...splits.map((s) => s.amount)));
  });
});

describe("custom splits", () => {
  it("must sum to 100% before the invoice can be approved", () => {
    expect(customSplitsValid([{ percent: 50 }, { percent: 30 }, { percent: 20 }])).toBe(true);
    expect(customSplitsValid([{ percent: 50 }, { percent: 30 }, { percent: 19.99 }])).toBe(false);
    expect(customSplitsValid([{ percent: 33.33 }, { percent: 33.33 }, { percent: 33.34 }])).toBe(true);
    expect(customSplitsValid([])).toBe(false);
    expect(percentTotal([{ percent: 33.33 }, { percent: 33.33 }])).toBe(66.66);
  });

  it("splits amounts exactly", () => {
    const splits = allocateCustom(1_000, [
      { propertyCode: "NYC-MID", percent: 33.33 },
      { propertyCode: "BOS-HBR", percent: 33.33 },
      { propertyCode: "MIA-RBY", percent: 33.34 },
    ]);
    expect(splits.reduce((s, x) => s + toCents(x.amount), 0)).toBe(100_000);
  });
});

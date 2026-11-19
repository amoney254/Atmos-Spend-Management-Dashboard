import { describe, expect, it } from "vitest";
import { BILLS, VENDORS } from "@/lib/seed/bills";
import { PROPERTIES } from "@/lib/seed/properties";
import { pmsContextForBill } from "@/lib/data/pms-context";
import { billAmountFor, costPerOccupiedRoom } from "@/lib/data/bills";
import type { Bill } from "@/lib/types";

const bill = (id: string) => BILLS.find((b) => b.id === id)!;
const vendorOf = (b: Bill) => VENDORS.find((v) => v.id === b.vendorId);

describe("cost per occupied room", () => {
  it("is non-capex bill totals for the scope and period over occupied room nights", () => {
    const nyc = PROPERTIES.find((p) => p.code === "NYC-MID")!;
    const expected =
      BILLS.filter((b) => b.status !== "draft" && b.status !== "void" && b.period === "2026-10" && b.department !== "capex")
        .map((b) => billAmountFor(b, "NYC-MID"))
        .reduce((s, v) => s + v, 0) / nyc.occupiedRoomNightsMtd;
    expect(costPerOccupiedRoom(BILLS, "NYC-MID", "2026-10")).toBeCloseTo(expected, 6);
  });

  it("excludes capex: the $214,000 Otis bill does not move it", () => {
    const without = BILLS.filter((b) => b.id !== "B-1004");
    expect(costPerOccupiedRoom(BILLS, "NYC-MID", "2026-10")).toBeCloseTo(costPerOccupiedRoom(without, "NYC-MID", "2026-10"), 8);
  });

  it("uses allocation splits for portfolio bills", () => {
    const ecolab = bill("B-1003");
    const others = BILLS.filter((b) => b.id !== "B-1003");
    const nyc = PROPERTIES.find((p) => p.code === "NYC-MID")!;
    const split = ecolab.allocation!.splits.find((s) => s.propertyCode === "NYC-MID")!.amount;
    // Ecolab is a September invoice, so check its own period.
    const delta = costPerOccupiedRoom(BILLS, "NYC-MID", ecolab.period, ["rooms"]) - costPerOccupiedRoom(others, "NYC-MID", ecolab.period, ["rooms"]);
    expect(delta).toBeCloseTo(split / nyc.occupiedRoomNightsMtd, 8);
  });
});

describe("pmsContextForBill", () => {
  it("B-1001 includes the Meridian Pharma group", () => {
    const ctx = pmsContextForBill(bill("B-1001"), BILLS, vendorOf(bill("B-1001")));
    expect(ctx.groups.map((g) => g.name)).toContain("Meridian Pharma");
    const meridian = ctx.groups.find((g) => g.name === "Meridian Pharma")!;
    expect(meridian).toMatchObject({ roomsPerNight: 140, arrival: "2026-10-22", departure: "2026-10-25", banquetEvents: 3, banquetCovers: 420 });
    expect(ctx.headline).toBe("Group on the books · 140 rooms Oct 22–25");
    expect(ctx.source).toBe("Opera Cloud");
  });

  it("F&B facts follow the specified order", () => {
    const ctx = pmsContextForBill(bill("B-1001"), BILLS, vendorOf(bill("B-1001")));
    expect(ctx.facts.map((f) => f.label)).toEqual([
      "Occupancy, next 7 days",
      "Covers, last 14 days",
      "Groups on the books, next 14 days",
      "F&B cost per occupied room, MTD",
      "Sysco, last 4 bills here",
    ]);
    expect(ctx.facts[1]).toMatchObject({ value: "4,862", sublabel: "Lobby Kitchen", source: "Micros" });
  });

  it("chooses facts by department", () => {
    expect(pmsContextForBill(bill("B-1005"), BILLS, vendorOf(bill("B-1005"))).facts.map((f) => f.label)).toEqual(["Occupancy over the billing period", "Cost per occupied room night", "Same period last year"]);
    expect(pmsContextForBill(bill("B-1006"), BILLS, vendorOf(bill("B-1006"))).facts[0]).toMatchObject({ label: "Headcount", source: "ADP" });
    expect(pmsContextForBill(bill("B-1004"), BILLS, vendorOf(bill("B-1004"))).facts[0].label).toBe("Rooms out of order, work window");
    const its = pmsContextForBill(bill("B-1008"), BILLS, vendorOf(bill("B-1008")));
    expect(its.facts.map((f) => f.label)).toEqual(["Rooms", "Contract, monthly", "Last 3 bills"]);
    expect(its.facts[1].value).toBe("$3,860.00");
  });

  it("states facts, not advice", () => {
    for (const b of BILLS.slice(0, 80)) {
      const ctx = pmsContextForBill(b, BILLS, vendorOf(b));
      for (const f of ctx.facts) expect(`${f.label} ${f.value} ${f.sublabel ?? ""}`).not.toMatch(/should|consider|recommend|because/i);
    }
  });
});

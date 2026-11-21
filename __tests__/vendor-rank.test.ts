import { describe, expect, it } from "vitest";
import { allSpendRecords, axisLabel, inScope, normalizeVendor, pageStart, pagerLabel, rankVendors, searchVendors, vendorPage, vendorRows, type AllSpendRecord } from "@/lib/data/all-spend";
import { BILLS, VENDORS } from "@/lib/seed/bills";
import { CARD_TRANSACTIONS } from "@/lib/seed/card";

const rec = (p: Partial<AllSpendRecord>): AllSpendRecord => ({ id: Math.random().toString(36), source: "card", date: "2026-10-05", owner: "NYC-MID", amount: 100, department: "fnb", category: "Food", vendor: "X", vendorKey: normalizeVendor(p.vendor ?? "X"), ...p });

describe("top vendors", () => {
  it("unifies card merchants and invoice vendors by normalized name", () => {
    expect(normalizeVendor("Sysco")).toBe(normalizeVendor("Sysco Corporation"));
    expect(normalizeVendor("Ecolab, Inc.")).toBe(normalizeVendor("ECOLAB LLC"));
    expect(normalizeVendor("Lather & Co.")).toBe(normalizeVendor("Lather and Company"));
    const ranked = rankVendors([
      rec({ vendor: "Sysco", amount: 300, source: "card" }),
      rec({ vendor: "Sysco Corporation", amount: 700, source: "invoice", vendorId: "V-1" }),
      rec({ vendor: "Ecolab", amount: 500, source: "invoice", vendorId: "V-2" }),
    ]);
    expect(ranked.map((v) => [v.name, v.total, v.card, v.invoices, v.vendorId])).toEqual([
      ["Sysco Corporation", 1000, 300, 700, "V-1"],
      ["Ecolab", 500, 0, 500, "V-2"],
    ]);
    expect(ranked[0].share).toBeCloseTo(1000 / 1500, 5);
  });

  it("breaks ties by name", () => {
    const ranked = rankVendors([rec({ vendor: "Zeta", amount: 200 }), rec({ vendor: "Alpha", amount: 200 }), rec({ vendor: "Mid", amount: 300 })]);
    expect(ranked.map((v) => v.name)).toEqual(["Mid", "Alpha", "Zeta"]);
  });

  it("follows the property scope", () => {
    const records = [rec({ vendor: "Sysco", amount: 900, owner: "NYC-MID" }), rec({ vendor: "Ecolab", amount: 500, owner: "BOS-HBR" }), rec({ vendor: "Ecolab", amount: 600, owner: "NYC-MID" })];
    expect(rankVendors(inScope(records, "BOS-HBR")).map((v) => v.name)).toEqual(["Ecolab"]);
    expect(rankVendors(inScope(records, null)).map((v) => v.name)).toEqual(["Ecolab", "Sysco"]);
  });

  it("on the seed, totals add up to all spend and no vendor appears twice", () => {
    const vendorName = (id: string | null) => VENDORS.find((v) => v.id === id)?.name ?? "Vendor";
    const records = allSpendRecords({ bills: BILLS, txns: CARD_TRANSACTIONS, vendorName }, "2026-10-01", "2026-10-19");
    const ranked = rankVendors(records);
    expect(new Set(ranked.map((v) => v.key)).size).toBe(ranked.length);
    expect(ranked.reduce((s, v) => s + v.total, 0)).toBeCloseTo(records.reduce((s, r) => s + r.amount, 0), 0);
    expect(ranked.some((v) => v.card > 0 && v.invoices > 0)).toBe(true);
  });
});

describe("vendor list on a fixed scale (Update 4)", () => {
  const recs = Array.from({ length: 12 }, (_, i) => rec({ vendor: `Vendor ${String.fromCharCode(65 + i)}`, amount: 1200 - i * 90, date: "2026-10-10" }));

  it("scales every bar to the #1 vendor's total on every page", () => {
    const rows = vendorRows(rankVendors(recs));
    expect(rows[0].fraction).toBe(1);
    for (const offset of [0, 5, 10]) {
      for (const r of vendorPage(rows, offset)) expect(r.fraction).toBeCloseTo(r.total / rows[0].total, 12);
    }
    const p2 = vendorPage(rows, 5);
    expect(Math.max(...p2.map((r) => r.fraction))).toBeLessThanOrEqual(rows[4].fraction);
    expect(vendorPage(rows, 10).map((r) => r.rank)).toEqual([11, 12]);
  });

  it("recomputes ranks and the scale when the period changes", () => {
    const older = rec({ vendor: "Vendor L", amount: 5000, date: "2026-09-01" });
    const all = vendorRows(rankVendors([...recs, older]));
    expect(all[0].name).toBe("Vendor L");
    const recent = vendorRows(rankVendors([...recs, older].filter((r) => r.date >= "2026-10-01")));
    expect(recent[0].name).toBe("Vendor A");
    expect(recent[0].fraction).toBe(1);
    expect(recent.find((r) => r.name === "Vendor B")!.fraction).not.toBe(all.find((r) => r.name === "Vendor B")!.fraction);
  });

  it("labels pages, including the last partial page", () => {
    expect(pagerLabel(0, 92)).toBe("1–5 of 92");
    expect(pagerLabel(45, 92)).toBe("46–50 of 92");
    expect(pagerLabel(90, 92)).toBe("91–92 of 92");
    expect(pagerLabel(0, 0)).toBe("0 of 0");
    expect(pageStart(0)).toBe(0);
    expect(pageStart(7)).toBe(5);
    expect(pageStart(-1)).toBe(0);
  });

  it("searches without renumbering", () => {
    const rows = vendorRows(rankVendors(recs));
    const hits = searchVendors(rows, "vendor g");
    expect(hits.map((r) => [r.name, r.rank])).toEqual([["Vendor G", 7]]);
    expect(searchVendors(rows, "  ")).toHaveLength(12);
  });

  it("labels the axis: every 3rd day back from today, week starts, months with the year on January", () => {
    const days = Array.from({ length: 30 }, (_, i) => ({ key: `d${i}`, start: "2026-10-01", label: `L${i}` }));
    const shown = days.map((d, i) => axisLabel("day", d, i, 30)).map((l, i) => (l ? i : -1)).filter((i) => i >= 0);
    expect(shown.at(-1)).toBe(29);
    expect(shown).toEqual([2, 5, 8, 11, 14, 17, 20, 23, 26, 29]);
    expect(axisLabel("week", { key: "2026-10-12", start: "2026-10-12", label: "" }, 0, 13)).toBe("Oct 12");
    expect(axisLabel("month", { key: "2026-01", start: "2026-01-01", label: "Jan" }, 3, 13)).toBe("Jan 2026");
    expect(axisLabel("month", { key: "2026-10", start: "2026-10-01", label: "Oct" }, 12, 13)).toBe("Oct");
  });
});

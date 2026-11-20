import { describe, expect, it } from "vitest";
import { allSpendRecords, inScope, normalizeVendor, rankVendors, type AllSpendRecord } from "@/lib/data/all-spend";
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

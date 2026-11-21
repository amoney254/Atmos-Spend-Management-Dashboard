import { describe, expect, it } from "vitest";
import { allSpendInsights, allSpendRecords, dailySeries, inScope, monthOccupancy, monthlySeries, normalizeVendor, sameDaysLastMonth, seasonsFor, splitTotals, weeklySeries } from "@/lib/data/all-spend";
import { BILLS, VENDORS } from "@/lib/seed/bills";
import { CARD_TRANSACTIONS } from "@/lib/seed/card";
import { PROPERTIES } from "@/lib/seed/properties";
import { HISTORY_MONTHS, SPEND_HISTORY } from "@/lib/seed/spend-history";
import { isCapexGl } from "@/lib/logic/spend";
import type { Bill, CardTransaction } from "@/lib/types";

const vendorName = (id: string | null) => VENDORS.find((v) => v.id === id)?.name ?? "Vendor";
const recs = allSpendRecords({ bills: BILLS, txns: CARD_TRANSACTIONS, vendorName }, "2026-10-01", "2026-10-19");

describe("unified spend selector: card and invoices", () => {
  it("counts posted card charges by date, never pending or declined", () => {
    const card = recs.filter((r) => r.source === "card");
    const ids = new Set(card.map((r) => r.id));
    for (const id of ids) expect(CARD_TRANSACTIONS.find((t) => t.id === id)?.status).toBe("cleared");
    const expected = CARD_TRANSACTIONS.filter((t) => t.status === "cleared" && t.date >= "2026-10-01" && t.date <= "2026-10-19" && !isCapexGl(t.glAccount));
    expect(splitTotals(card).card).toBeCloseTo(expected.reduce((s, t) => s + t.amount, 0), 1);
  });

  it("counts invoices by invoice date, not drafts, void or sent back", () => {
    const inv = recs.filter((r) => r.source === "invoice");
    for (const r of inv) {
      const b = BILLS.find((x) => x.id === r.id)!;
      expect(["draft", "void", "sent-back"]).not.toContain(b.status);
      expect(b.invoiceDate >= "2026-10-01" && b.invoiceDate <= "2026-10-19").toBe(true);
    }
  });

  it("splits allocated items by property share and the total is card plus invoices", () => {
    const t = splitTotals(recs);
    expect(t.total).toBeCloseTo(t.card + t.invoices, 2);
    const byProperty = PROPERTIES.reduce((s, p) => s + splitTotals(inScope(recs, p.code)).total, 0) + splitTotals(inScope(recs, "GROUP")).total;
    expect(byProperty).toBeCloseTo(t.total, 0);
  });

  it("small fixtures: pending, declined and capex stay out", () => {
    const txn = (p: Partial<CardTransaction>) => ({ id: "T", merchant: "Sysco", category: "Food", department: "fnb", glAccount: "5110", amount: 10, date: "2026-10-05", status: "cleared", propertyCode: "NYC-MID", ...p }) as CardTransaction;
    const bill = (p: Partial<Bill>) => ({ id: "B", vendorId: null, status: "paid", invoiceDate: "2026-10-05", department: "fnb", glAccount: "5110", total: 100, propertyCode: "NYC-MID", allocation: null, ...p }) as Bill;
    const r = allSpendRecords({ bills: [bill({}), bill({ id: "B2", status: "draft" }), bill({ id: "B3", glAccount: "1610" })], txns: [txn({}), txn({ id: "T2", status: "pending" }), txn({ id: "T3", status: "declined" })], vendorName: () => "Sysco" }, "2026-10-01", "2026-10-31");
    expect(r.map((x) => x.id).sort()).toEqual(["B", "T"]);
  });

  it("matches vendors across card and invoices", () => {
    expect(normalizeVendor("Home Depot Pro")).toBe(normalizeVendor("The Home Depot, Inc."));
    expect(normalizeVendor("Ecolab")).toBe("ecolab");
    const i = allSpendInsights(recs, []);
    expect(i.vendor!.total).toBeCloseTo(i.vendor!.card + i.vendor!.invoices, 2);
  });

  it("compares against the same days last month", () => {
    expect(sameDaysLastMonth("2026-10-01", "2026-10-19")).toEqual({ start: "2026-09-01", end: "2026-09-19" });
    expect(sameDaysLastMonth("2026-03-01", "2026-03-31")).toEqual({ start: "2026-02-01", end: "2026-02-28" });
  });
});

describe("spend over time", () => {
  it("has 30 days, 13 weeks and 13 months, with the current one last", () => {
    expect(dailySeries(recs, "2026-10-19")).toHaveLength(30);
    const w = weeklySeries(recs, "2026-10-19");
    expect(w).toHaveLength(13);
    expect(w.at(-1)).toMatchObject({ start: "2026-10-19", current: true });
    const m = monthlySeries(SPEND_HISTORY, recs, null, "2026-10-19");
    expect(m.map((x) => x.key)).toEqual([...HISTORY_MONTHS, "2026-10"]);
    expect(m.at(-1)?.current).toBe(true);
    expect(m.at(-1)?.total).toBeCloseTo(splitTotals(recs).total, 1);
  });
});

describe("season banding", () => {
  it("splits the 12 closed months into 4 peak, 4 shoulder and 4 low by occupancy", () => {
    const s = seasonsFor(PROPERTIES);
    const months = Object.keys(s);
    expect(months.sort()).toEqual([...HISTORY_MONTHS].sort());
    const count = (k: string) => months.filter((m) => s[m].season === k).length;
    expect([count("peak"), count("shoulder"), count("low")]).toEqual([4, 4, 4]);
    const min = (k: string) => Math.min(...months.filter((m) => s[m].season === k).map((m) => s[m].occupancy));
    const max = (k: string) => Math.max(...months.filter((m) => s[m].season === k).map((m) => s[m].occupancy));
    expect(min("peak")).toBeGreaterThanOrEqual(max("shoulder"));
    expect(min("shoulder")).toBeGreaterThanOrEqual(max("low"));
  });

  it("the group weights occupancy by rooms; one property uses its own", () => {
    const [a, b] = PROPERTIES;
    const m = "2026-07";
    const weighted = monthOccupancy([a, b], m);
    const ownA = monthOccupancy([a], m);
    const ownB = monthOccupancy([b], m);
    expect(weighted).toBeCloseTo((ownA * a.rooms + ownB * b.rooms) / (a.rooms + b.rooms), 0);
    expect(seasonsFor([a])[m].occupancy).toBe(ownA);
  });
});

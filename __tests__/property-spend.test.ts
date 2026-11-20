import { describe, expect, it } from "vitest";
import { BILLS, VENDORS } from "@/lib/seed/bills";
import { CARD_TRANSACTIONS } from "@/lib/seed/card";
import { EXPENSES } from "@/lib/seed/expenses";
import { PROPERTIES } from "@/lib/seed/properties";
import { SPEND_HISTORY } from "@/lib/seed/spend-history";
import { toCents } from "@/lib/logic/money";
import { CLOSED_MONTH, MONTH_START, cumulative, dailySpend, costPerOccupiedRoom, needsAttention, occupiedRoomNights, records, spendOf } from "@/lib/data/property-spend";
import type { Bill } from "@/lib/types";

const inputs = { bills: BILLS, txns: CARD_TRANSACTIONS, expenses: EXPENSES, vendors: VENDORS };
const TODAY = "2026-10-19";
const cents = (xs: number[]) => xs.reduce((s, x) => s + toCents(x), 0);
const isCapex = (gl: string | null) => gl === "1610" || gl === "1620";

describe("property spend", () => {
  const mtd = records(inputs, MONTH_START, TODAY);

  it("spend MTD = invoices + card + out-of-pocket expenses, allocations by share, capex excluded", () => {
    for (const p of PROPERTIES) {
      const bills = BILLS.filter((b) => !["draft", "void", "sent-back"].includes(b.status) && b.invoiceDate >= MONTH_START && b.invoiceDate <= TODAY && !isCapex(b.glAccount));
      const billCents = cents(bills.flatMap((b) => (b.allocation && b.allocation.splits.length > 1 ? b.allocation.splits.filter((s) => s.propertyCode === p.code).map((s) => s.amount) : b.propertyCode === p.code ? [b.total] : [])));
      const txns = CARD_TRANSACTIONS.filter((t) => t.status !== "declined" && t.date >= MONTH_START && t.date <= TODAY && !isCapex(t.glAccount));
      const cardCents = cents(txns.flatMap((t) => (t.allocationSplits ? t.allocationSplits.filter((s) => s.propertyCode === p.code).map((s) => s.amount) : t.propertyCode === p.code ? [t.amount] : [])));
      const expCents = cents(EXPENSES.filter((e) => e.source === "out-of-pocket" && e.propertyCode === p.code && e.date >= MONTH_START && e.date <= TODAY).map((e) => e.amount));
      expect(toCents(spendOf(mtd, p.code))).toBe(billCents + cardCents + expCents);
    }
  });

  it("never counts card-sourced expenses twice", () => {
    expect(mtd.filter((r) => r.source === "expense").every((r) => EXPENSES.find((e) => e.id === r.id)?.source === "out-of-pocket")).toBe(true);
  });

  it("excludes capex, which Otis OT-55102 at Midtown is", () => {
    const otis = mtd.filter((r) => r.id === "B-1004");
    expect(otis).toHaveLength(1);
    expect(otis[0].capex).toBe(true);
    expect(spendOf(otis, "NYC-MID")).toBe(0);
  });

  it("the 12 property rows plus Group-only costs equal the portfolio total", () => {
    const rows = cents(PROPERTIES.map((p) => spendOf(mtd, p.code)));
    expect(rows + toCents(spendOf(mtd, "GROUP"))).toBe(toCents(spendOf(mtd, null)));
    expect(toCents(spendOf(mtd, "GROUP"))).toBeGreaterThan(0);
  });

  it("cost per occupied room = closed-month spend ÷ closed-month occupied room nights (Sage Intacct)", () => {
    for (const p of PROPERTIES) {
      const nights = occupiedRoomNights(p, CLOSED_MONTH.start, CLOSED_MONTH.end);
      expect(Math.abs(nights - p.occupiedRoomNightsClosedMonth)).toBeLessThanOrEqual(1);
      expect(costPerOccupiedRoom(spendOf(mtd, p.code), nights)).toBe(Math.round((spendOf(mtd, p.code) / nights) * 100) / 100);
    }
  });

  it("has no occupancy for the open month: ΛTMOS isn't connected to a PMS", () => {
    for (const p of PROPERTIES) expect(occupiedRoomNights(p, MONTH_START, TODAY)).toBe(0);
  });

  it("counts each needs-attention item once", () => {
    const bill = BILLS.find((b) => b.id === "B-1001")!;
    const both: Bill = { ...bill, id: "B-TEST", status: "needs-approval", missingItems: ["missing-w9"], flags: [] };
    const items = needsAttention("NYC-MID", { ...inputs, bills: [both], txns: [], expenses: [], txnPolicy: new Map(), expensePolicy: new Map() });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ id: "B-TEST", category: "bill-missing" });
  });

  it("Aug and Sep 2026 history equals the totals from the detailed records", () => {
    for (const month of ["2026-08", "2026-09"]) {
      const end = month === "2026-08" ? "2026-08-31" : "2026-09-30";
      const recs = records(inputs, `${month}-01`, end);
      for (const owner of [...PROPERTIES.map((p) => p.code), "GROUP" as const]) {
        const h = SPEND_HISTORY[owner].find((m) => m.month === month)!;
        expect(toCents(h.bills) + toCents(h.card) + toCents(h.expenses)).toBe(toCents(spendOf(recs, owner)));
      }
    }
  });

  it("cumulative Oct 1–19 for each property equals its Current value", () => {
    for (const p of PROPERTIES) {
      const series = cumulative(dailySpend(mtd, p.code, MONTH_START, TODAY));
      expect(series).toHaveLength(19);
      expect(toCents(series[18])).toBe(toCents(spendOf(mtd, p.code)));
    }
  });
});

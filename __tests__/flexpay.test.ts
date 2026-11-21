import { describe, expect, it } from "vitest";
import { computeFlexPay, flexPayAvailability, flexPayAvailable, flexPayFee, vendorArrivalDate } from "@/lib/logic/flexpay";
import { roundHalfUpToCents } from "@/lib/logic/money";
import { FLEXPAY_LIMIT, FLEXPAY_RATES, FLEXPAY_SUB_LIMITS } from "@/lib/config/credit";
import { BILLS, VENDORS } from "@/lib/seed/bills";
import { flexPayByProperty, flexPayRoomsForBill, loansFromBills } from "@/lib/data/flexpay";

describe("computeFlexPay", () => {
  it.each([
    [16_780.4, 30, "2026-10-26", 263.45, 17_043.85, "2026-11-25"],
    [16_780.4, 60, "2026-10-26", 528.58, 17_308.98, "2026-12-28"],
    [214_000, 60, "2026-11-16", 6_741.0, 220_741.0, "2027-01-15"],
    [214_000, 30, "2026-11-16", 3_359.8, 217_359.8, "2026-12-16"],
    [11_244.18, 30, "2026-10-27", 176.53, 11_420.71, "2026-11-27"],
  ] as const)("%s at %s days paid %s", (amount, term, payDate, fee, total, repay) => {
    const q = computeFlexPay(amount, term, payDate);
    expect(q.rate).toBe(FLEXPAY_RATES[term]);
    expect(q.fee).toBe(fee);
    expect(q.totalRepay).toBe(total);
    expect(q.repayDate).toBe(repay);
  });

  it("rolls a holiday repay date forward without changing the fee", () => {
    // Oct 26 + 60 = Dec 25 (holiday), then a weekend → Dec 28.
    const q = computeFlexPay(16_780.4, 60, "2026-10-26");
    expect(q.repayDate).toBe("2026-12-28");
    expect(q.fee).toBe(528.58);
    // Thanksgiving rolls to Friday.
    expect(computeFlexPay(11_244.18, 30, "2026-10-27").repayDate).toBe("2026-11-27");
  });

  it("pays the vendor in full two business days after the pay date", () => {
    expect(vendorArrivalDate("2026-10-26")).toBe("2026-10-28");
    expect(vendorArrivalDate("2026-11-25")).toBe("2026-11-30");
  });
});

describe("rounding", () => {
  it("rounds 0.005 up", () => {
    expect(roundHalfUpToCents(1.005)).toBe(1.01);
    expect(roundHalfUpToCents(2.675)).toBe(2.68);
    expect(roundHalfUpToCents(0.004)).toBe(0);
  });

  it("rounds an exact half-cent fee up, on integer cents", () => {
    // $50.00 × 1.57% = 78.5¢ → 79¢; $10.00 × 3.15% = 31.5¢ → 32¢.
    expect(flexPayFee(50, 0.0157)).toBe(0.79);
    expect(flexPayFee(10, 0.0315)).toBe(0.32);
  });
});

describe("availability", () => {
  const loans = [
    { status: "active" as const, totalRepay: 300_000 },
    { status: "scheduled" as const, totalRepay: 100_000 },
    { status: "overdue" as const, totalRepay: 50_000 },
    { status: "repaid" as const, totalRepay: 900_000 },
  ];

  it("subtracts scheduled, active and overdue repayments from the limit", () => {
    expect(flexPayAvailable(loans)).toBe(FLEXPAY_LIMIT - 450_000);
  });

  const bill = { total: 20_000, flags: [] as ("possible-duplicate" | "bank-details-changed")[] };
  const vendor = { status: "active" as const };

  it("is available for a clean invoice under the limit", () => {
    expect(flexPayAvailability(bill, vendor, 550_000).available).toBe(true);
  });

  it("is unavailable when the invoice exceeds FlexPay available", () => {
    const a = flexPayAvailability({ ...bill, total: 600_000 }, vendor, 550_000);
    expect(a.available).toBe(false);
    if (!a.available) expect(a.reason).toBe("Invoice exceeds group FlexPay available of $550,000.00.");
  });

  it("is unavailable when the invoice exceeds its property's FlexPay available, and names the property", () => {
    const a = flexPayAvailability(bill, vendor, 550_000, 0, [{ name: "Hotelify Airport", available: 15_000, amount: 20_000 }]);
    expect(a.available).toBe(false);
    if (!a.available) expect(a.reason).toBe("Invoice exceeds Hotelify Airport FlexPay available of $15,000.00.");
  });

  it("is unavailable for a bank-details change, pending vendor or possible duplicate", () => {
    expect(flexPayAvailability({ ...bill, flags: ["bank-details-changed"] }, vendor, 550_000).available).toBe(false);
    expect(flexPayAvailability(bill, { status: "pending-approval" }, 550_000).available).toBe(false);
    expect(flexPayAvailability({ ...bill, flags: ["possible-duplicate"] }, vendor, 550_000).available).toBe(false);
  });
});

describe("FlexPay sub-limits", () => {
  const loans = loansFromBills(BILLS);
  const byProperty = flexPayByProperty(loans, BILLS);

  it("sets each property's sub-limit by brand and keeps every property inside it", () => {
    expect(byProperty["NYC-MID"].limit).toBe(FLEXPAY_SUB_LIMITS["Hotelify Grand"]);
    expect(byProperty["BOS-HBR"].limit).toBe(200_000);
    expect(byProperty["ORD-APT"].limit).toBe(100_000);
    for (const p of Object.values(byProperty)) expect(p.used).toBeLessThanOrEqual(p.limit);
  });

  it("Otis $214,000 at NYC-MID fits under its $250,000 sub-limit", () => {
    const otis = BILLS.find((b) => b.id === "B-1004")!;
    const rooms = flexPayRoomsForBill(otis, byProperty);
    expect(rooms).toEqual([expect.objectContaining({ name: "Hotelify Midtown", amount: 214_000 })]);
    expect(rooms[0].available).toBeGreaterThanOrEqual(214_000);
    const vendor = VENDORS.find((v) => v.id === otis.vendorId)!;
    expect(flexPayAvailability(otis, vendor, flexPayAvailable(loans), 0, rooms)).toEqual({ available: true });
  });

  it("names the property when an invoice exceeds the property sub-limit but not the group", () => {
    const bill = BILLS.find((b) => b.propertyCode === "ORD-APT" && b.status === "needs-approval")!;
    const room = flexPayRoomsForBill(bill, byProperty)[0].available;
    const big = { ...bill, total: room + 5_000 };
    expect(flexPayAvailable(loans)).toBeGreaterThan(big.total);
    const a = flexPayAvailability(big, { status: "active" }, flexPayAvailable(loans), 0, flexPayRoomsForBill(big, byProperty));
    expect(a.available).toBe(false);
    if (!a.available) expect(a.reason).toMatch(/^Invoice exceeds Hotelify Airport FlexPay available of \$/);
  });
});

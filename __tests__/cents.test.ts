import { centsToDollars, dollarsToCents, feeCents, nullableCentsToDollars, nullableDollarsToCents, rateToBps, sumCents } from "@/lib/db/cents";
import { flexPayFee } from "@/lib/logic/flexpay";
import { FLEXPAY_RATES } from "@/lib/config/credit";
import { BILLS } from "@/lib/seed/bills";

describe("dollarsToCents", () => {
  it("rounds on the decimal value, not the float", () => {
    expect(dollarsToCents(1.005)).toBe(101);
    expect(dollarsToCents(0.1 + 0.2)).toBe(30);
    expect(dollarsToCents(16780.4)).toBe(1_678_040);
    expect(dollarsToCents(1e-7)).toBe(0);
  });
  it("handles negatives symmetrically and never returns -0", () => {
    expect(dollarsToCents(-1.005)).toBe(-101);
    expect(Object.is(dollarsToCents(-0.001), 0)).toBe(true);
  });
  it("rejects non-finite and unsafe amounts", () => {
    expect(() => dollarsToCents(Number.NaN)).toThrow(RangeError);
    expect(() => dollarsToCents(Infinity)).toThrow(RangeError);
    expect(() => dollarsToCents(1e17)).toThrow(RangeError);
    expect(() => dollarsToCents(1e21)).toThrow(RangeError);
    expect(() => dollarsToCents(-1e21)).toThrow(RangeError);
  });
});

describe("centsToDollars", () => {
  it("accepts what Postgres/PostgREST return for bigint", () => {
    expect(centsToDollars(1_678_040)).toBe(16780.4);
    expect(centsToDollars("1678040")).toBe(16780.4);
    expect(centsToDollars(BigInt(-250))).toBe(-2.5);
  });
  it("rejects fractional cents", () => {
    expect(() => centsToDollars(10.5)).toThrow(RangeError);
    expect(() => centsToDollars("12.34")).toThrow(RangeError);
  });
  it("keeps null for nullable columns", () => {
    expect(nullableCentsToDollars(null)).toBeNull();
    expect(nullableDollarsToCents(undefined)).toBeNull();
    expect(nullableDollarsToCents(250_000)).toBe(25_000_000);
  });
});

describe("money on integers", () => {
  it("every seed invoice survives dollars -> cents -> dollars", () => {
    for (const b of BILLS) {
      expect(centsToDollars(dollarsToCents(b.total))).toBe(b.total);
      expect(sumCents(b.lineItems.map((l) => dollarsToCents(l.amount)))).toBe(dollarsToCents(b.subtotal));
    }
  });
  it("FlexPay fee in basis points matches the UI's fee for every amount", () => {
    for (const term of [30, 60] as const) {
      const bps = rateToBps(FLEXPAY_RATES[term]);
      expect(bps).toBe(term === 30 ? 157 : 315);
      for (const b of BILLS) expect(feeCents(dollarsToCents(b.total), bps)).toBe(dollarsToCents(flexPayFee(b.total, FLEXPAY_RATES[term])));
    }
  });
  it("rounds fees half-up", () => {
    // 50 cents × 1% = 0.5 cent -> 1 cent; 49 cents -> 0.
    expect(feeCents(50, 100)).toBe(1);
    expect(feeCents(49, 100)).toBe(0);
    expect(() => feeCents(-1, 100)).toThrow(RangeError);
  });
});

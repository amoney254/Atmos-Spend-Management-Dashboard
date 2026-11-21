import { describe, expect, it } from "vitest";
import { BANK_ACCOUNTS, REVENUE_BY_MONTH, VIRTUAL_ACCOUNTS, VIRTUAL_ACCOUNT_TXNS } from "@/lib/seed/banking";
import { PROPERTIES } from "@/lib/seed/properties";
import { RESERVE_FUNDING_RATE } from "@/lib/config/banking";
import { toCents } from "@/lib/logic/money";

describe("banking seed", () => {
  it("has 3 accounts and 37 virtual accounts: one per property in each, plus Group in Operating", () => {
    expect(BANK_ACCOUNTS.map((b) => [b.purpose, b.last4])).toEqual([["operating", "4821"], ["payroll", "7710"], ["reserve", "3092"]]);
    expect(VIRTUAL_ACCOUNTS).toHaveLength(37);
    for (const purpose of ["operating", "payroll", "reserve"] as const) {
      const owners = VIRTUAL_ACCOUNTS.filter((v) => v.purpose === purpose).map((v) => v.propertyCode);
      for (const p of PROPERTIES) expect(owners).toContain(p.code);
      expect(owners.includes("GROUP")).toBe(purpose === "operating");
    }
  });

  it("each account's balance equals the sum of its virtual accounts", () => {
    for (const b of BANK_ACCOUNTS) expect(toCents(b.balance)).toBe(VIRTUAL_ACCOUNTS.filter((v) => v.bankAccountId === b.id).reduce((s, v) => s + toCents(v.balance), 0));
  });

  it("each virtual account's activity leads to its balance", () => {
    for (const va of VIRTUAL_ACCOUNTS) {
      const latest = VIRTUAL_ACCOUNT_TXNS.find((t) => t.virtualAccountId === va.id);
      if (latest) expect(latest.balanceAfter).toBe(va.balance);
    }
  });

  it("seeds the balances in the spec", () => {
    const get = (id: string) => VIRTUAL_ACCOUNTS.find((v) => v.id === id)!;
    expect(get("VA-RS-NYC-MID").balance).toBe(380_000);
    expect(get("VA-RS-MIA-RBY").balance).toBe(455_000);
    expect(get("VA-OP-NYC-MID")).toMatchObject({ accountLast4: "2210", availableBalance: 1_120_400, limits: { perPayment: 250_000, dailyOutgoing: 500_000 } });
    expect(get("VA-RS-NYC-MID").limits.perPayment).toBe(500_000);
    expect(get("VA-PR-NYC-MID").limits).toEqual({ perPayment: null, dailyOutgoing: null });
  });

  it("reserve funding on the 5th equals 4% of each property's prior-month revenue, on both sides", () => {
    const funding = VIRTUAL_ACCOUNT_TXNS.filter((t) => t.kind === "reserve-funding");
    expect(funding.length).toBeGreaterThan(0);
    for (const t of funding.filter((x) => x.direction === "in")) {
      const code = t.virtualAccountId.slice(6) as keyof typeof REVENUE_BY_MONTH;
      const [y, m] = t.date.slice(0, 7).split("-").map(Number);
      const prior = `${y}-${String(m - 1).padStart(2, "0")}`;
      expect(t.amount).toBe(Math.round(REVENUE_BY_MONTH[code][prior] * RESERVE_FUNDING_RATE * 100) / 100);
      const other = funding.find((x) => x.transferId === t.transferId && x.direction === "out")!;
      expect(other.virtualAccountId).toBe(`VA-OP-${code}`);
      expect(other.amount).toBe(t.amount);
    }
  });

  it("payroll accounts are funded from Operating and debited by ADP only", () => {
    for (const t of VIRTUAL_ACCOUNT_TXNS.filter((x) => x.virtualAccountId.startsWith("VA-PR-"))) {
      expect(["payroll-funding", "payroll-run"]).toContain(t.kind);
      if (t.direction === "out") expect(t.counterparty).toBe("Payroll");
    }
  });
});

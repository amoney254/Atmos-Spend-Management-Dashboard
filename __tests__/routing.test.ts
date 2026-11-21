import { describe, expect, it } from "vitest";
import { BILLS } from "@/lib/seed/bills";
import { VIRTUAL_ACCOUNTS } from "@/lib/seed/banking";
import { achDescription, canPayFrom, resolvePayingAccount, resolvePayingAccountId, routedAccountShortLabel, type ScheduledFlow } from "@/lib/logic/routing";
import { virtualAccountLabel } from "@/lib/data/banking";
import { loansFromBills } from "@/lib/data/flexpay";
import type { VirtualAccount } from "@/lib/types";

const bill = (id: string) => BILLS.find((b) => b.id === id)!;

describe("resolvePayingAccount", () => {
  it("B-1001 pays from Operating · NYC-MID", () => {
    const va = resolvePayingAccount(bill("B-1001"), VIRTUAL_ACCOUNTS)!;
    expect(va.id).toBe("VA-OP-NYC-MID");
    expect(virtualAccountLabel(va)).toBe("Operating · Hotelify Midtown ••2210");
  });

  it("B-1004 (Otis capex, GL 1620) pays from Reserve · NYC-MID, and its FlexPay repays from there", () => {
    expect(resolvePayingAccountId(bill("B-1004"))).toBe("VA-RS-NYC-MID");
    expect(routedAccountShortLabel(bill("B-1004"))).toBe("Reserve · NYC-MID");
  });

  it("B-1003 (Ecolab allocation) pays from Operating · Group", () => {
    expect(resolvePayingAccountId(bill("B-1003"))).toBe("VA-OP-GROUP");
  });

  it("never routes an invoice to a Payroll account", () => {
    for (const b of BILLS) expect(resolvePayingAccountId(b)).not.toMatch(/^VA-PR-/);
  });

  it("FlexPay repayments debit the account that would have paid the invoice", () => {
    for (const l of loansFromBills(BILLS)) expect(l.repaymentAccountId).toBe(resolvePayingAccountId(bill(l.billId)));
  });

  it("formats the ACH company entry description", () => {
    expect(achDescription({ propertyCode: "NYC-MID", invoiceNumber: "INV-88213", allocation: undefined })).toBe("HTLFY NYC-MID INV-88213");
  });
});

describe("canPayFrom", () => {
  const b = bill("B-1001");
  const account: VirtualAccount = { id: "VA-OP-NYC-MID", bankAccountId: "BA-4821", purpose: "operating", propertyCode: "NYC-MID", accountLast4: "2210", balance: 300_000, availableBalance: 300_000, limits: { perPayment: 250_000, dailyOutgoing: 500_000 }, usedToday: 0, status: "active" };
  const flow = (f: Partial<ScheduledFlow>): ScheduledFlow => ({ virtualAccountId: account.id, date: "2026-10-22", amount: 0, direction: "out", certain: true, kind: "bill", description: "", ...f });

  it("passes within limits and balance", () => {
    expect(canPayFrom(b, account, 20_000, "2026-10-26", [], "2026-10-19")).toMatchObject({ ok: true, problems: [] });
  });

  it("fails over the per-payment limit", () => {
    const r = canPayFrom(b, account, 260_000, "2026-10-26", [], "2026-10-19");
    expect(r.ok).toBe(false);
    expect(r.problems).toContain("Over the bank's per-payment limit of $250,000.00 on this account.");
  });

  it("fails over the daily outgoing limit", () => {
    const r = canPayFrom(b, { ...account, availableBalance: 2_000_000 }, 200_000, "2026-10-26", [flow({ date: "2026-10-26", amount: 350_000 })], "2026-10-19");
    expect(r.ok).toBe(false);
    expect(r.problems.some((p) => p.startsWith("Over the bank's daily outgoing limit of $500,000.00"))).toBe(true);
  });

  it("fails over the projected available balance on the pay date", () => {
    const r = canPayFrom(b, account, 100_000, "2026-10-26", [flow({ date: "2026-10-21", amount: 250_000 })], "2026-10-19");
    expect(r.projectedAvailable).toBe(50_000);
    expect(r.problems).toContain("Over the projected available balance of $50,000.00 on the pay date.");
  });

  it("counts certain inflows before the pay date, but not uncertain ones", () => {
    const flows = [flow({ date: "2026-10-21", amount: 250_000 }), flow({ date: "2026-10-22", amount: 80_000, direction: "in", kind: "transfer" }), flow({ date: "2026-10-23", amount: 500_000, direction: "in", certain: false })];
    expect(canPayFrom(b, account, 100_000, "2026-10-26", flows, "2026-10-19")).toMatchObject({ ok: true, projectedAvailable: 130_000 });
  });

  it("rejects a Payroll account and an account routing doesn't allow", () => {
    const payroll = { ...account, id: "VA-PR-NYC-MID", purpose: "payroll" as const, limits: { perPayment: null, dailyOutgoing: null } };
    expect(canPayFrom(b, payroll, 1_000, "2026-10-26", [], "2026-10-19").problems).toContain("Payroll virtual accounts can't pay invoices.");
    expect(canPayFrom(b, { ...account, id: "VA-RS-NYC-MID", purpose: "reserve" }, 1_000, "2026-10-26", [], "2026-10-19").problems).toContain("The routing rules don't allow this account for this invoice.");
  });
});

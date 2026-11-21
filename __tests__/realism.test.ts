import { describe, expect, it } from "vitest";
import { BILLS } from "@/lib/seed/bills";
import { CARD_TRANSACTIONS } from "@/lib/seed/card";
import { CONNECTIONS } from "@/lib/seed/connections";
import { IN_APP_NOTIFICATIONS } from "@/lib/seed/notifications";
import { loansFromBills } from "@/lib/data/flexpay";

// The demo is for sales: a well-run portfolio with a few ordinary exceptions,
// and nothing that suggests Atmos or its connections are getting things wrong.
describe("seed realism", () => {
  it("has no failed or returned payments", () => {
    expect(BILLS.filter((b) => b.status === "failed")).toEqual([]);
    expect(BILLS.filter((b) => b.returnCode)).toEqual([]);
  });

  it("has no overdue FlexPay", () => {
    expect(loansFromBills(BILLS).filter((l) => l.status === "overdue")).toEqual([]);
  });

  it("every connection is connected with no failed syncs or deliveries", () => {
    for (const c of CONNECTIONS) {
      expect(c.status).toBe("connected");
      for (const r of c.runs) expect(r.result).toBe("success");
      for (const d of c.deliveries ?? []) expect(d.result).toBe("delivered");
    }
  });

  it("no notification reports a failure, a degraded connection or a calendar", () => {
    const events = IN_APP_NOTIFICATIONS.map((n) => n.eventId);
    expect(events).not.toContain("payment-failed");
    expect(events).not.toContain("connection-degraded");
    for (const n of IN_APP_NOTIFICATIONS) expect(n.message).not.toMatch(/calendar|degraded|returned|failed/i);
  });

  it("card flags are rare and ordinary", () => {
    const flagged = CARD_TRANSACTIONS.filter((t) => t.flagged);
    expect(flagged.length / CARD_TRANSACTIONS.length).toBeLessThan(0.03);
    expect(flagged.map((t) => t.flagReason)).not.toContainEqual(expect.stringMatching(/weekend/i));
    expect(flagged.some((t) => /Charged twice by the merchant/.test(t.flagReason ?? ""))).toBe(true);
    expect(flagged.some((t) => /waiting on GM approval/.test(t.flagReason ?? ""))).toBe(true);
  });

  it("declines are a handful, each with a plain reason", () => {
    const declined = CARD_TRANSACTIONS.filter((t) => t.status === "declined");
    expect(declined.length).toBeLessThanOrEqual(4);
    for (const t of declined) expect(t.declineReason).toBeTruthy();
    expect(declined.map((t) => t.declineReason)).toEqual(expect.arrayContaining(["Card frozen", "Merchant category blocked on this card"]));
  });

  it("invoices sent back carry business reasons, and only one or two", () => {
    const sent = BILLS.filter((b) => b.status === "sent-back");
    expect(sent.length).toBeGreaterThanOrEqual(1);
    expect(sent.length).toBeLessThanOrEqual(2);
    const notes = sent.map((b) => b.history.find((h) => h.action === "Sent back")?.detail);
    for (const n of notes) expect(["Hold until the work is finished.", "Waiting on the signed delivery note."]).toContain(n);
  });

  it("keeps the believable exceptions: a duplicate held and a vendor bank change", () => {
    expect(BILLS.some((b) => b.flags?.includes("possible-duplicate"))).toBe(true);
    expect(IN_APP_NOTIFICATIONS.some((n) => n.eventId === "vendor-bank-change")).toBe(true);
  });
});

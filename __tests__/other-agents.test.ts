import { describe, expect, it } from "vitest";
import { CAPITALIZATION_THRESHOLD, captureDecisions, codingDecisions } from "@/lib/logic/other-agents";
import { CARD_TRANSACTIONS } from "@/lib/seed/card";
import { BILLS, VENDORS } from "@/lib/seed/bills";
import { RECURRING_BILLS } from "@/lib/seed/recurring";
import type { CardTransaction } from "@/lib/types";

const oct = CARD_TRANSACTIONS.filter((t) => t.date.startsWith("2026-10"));
const teamOf = () => "Engineering";

describe("USALI coding agent", () => {
  it("asks a person only for real judgment calls", () => {
    const repair = { ...oct.find((t) => t.merchant === "Home Depot Pro")!, id: "X-1", amount: CAPITALIZATION_THRESHOLD + 100 } as CardTransaction;
    const small = { ...repair, id: "X-2", amount: 120 };
    const d = codingDecisions([repair, small], { mode: "autonomous", teamOf, approver: "Amanda Yeung" });
    expect(d.find((x) => x.id === "X-1")).toMatchObject({ needsPerson: true, why: "Over the $2,500.00 capitalization threshold" });
    expect(d.find((x) => x.id === "X-2")?.needsPerson).toBeFalsy();
  });
  it("explains each code: past coding, line items or the merchant; fixed rules use the merchant mapping only", () => {
    const auto = codingDecisions(oct, { mode: "autonomous", teamOf, approver: "Amanda Yeung" });
    expect(auto.some((d) => /^Coded like .+'s last \d+ /.test(d.why))).toBe(true);
    expect(auto.some((d) => d.why.startsWith("Receipt line items"))).toBe(true);
    const fixed = codingDecisions(oct, { mode: "fixed", teamOf, approver: "Amanda Yeung" });
    expect(fixed.filter((d) => !d.needsPerson).every((d) => d.why === "Fixed rules: merchant mapping")).toBe(true);
    expect(auto.filter((d) => d.needsPerson).length / auto.length).toBeLessThan(0.05);
  });
});

describe("invoice capture agent", () => {
  const vendorName = (id: string | null) => VENDORS.find((v) => v.id === id)?.name ?? "Vendor";
  it("holds duplicates and attaches recurring schedules when autonomous", () => {
    const d = captureDecisions(BILLS, { mode: "autonomous", vendorName, monthPrefix: "2026-10", schedules: RECURRING_BILLS });
    expect(d.length).toBeGreaterThan(0);
    for (const x of d) expect(x.why).not.toMatch(/suggest|recommend|you should/i);
    const fixed = captureDecisions(BILLS, { mode: "fixed", vendorName, monthPrefix: "2026-10", schedules: RECURRING_BILLS });
    expect(fixed.some((x) => x.why.startsWith("Attached"))).toBe(false);
  });
});

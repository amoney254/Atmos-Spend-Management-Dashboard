import { describe, expect, it } from "vitest";
import { CARDS, CARD_CHARGE_ARCHIVE, CARD_TRANSACTIONS } from "@/lib/seed/card";
import { detectRecurring, type ChargeLike } from "@/lib/logic/recurring-detection";

const charge = (date: string, amount: number, merchant = "Acme Music", cardId = "C-99"): ChargeLike => ({ id: `${merchant}-${date}`, merchant, cardId, date, amount, status: "cleared" });

describe("detectRecurring", () => {
  it("finds the five seeded physical-card merchants and nothing else", () => {
    const found = detectRecurring([...CARD_CHARGE_ARCHIVE, ...CARD_TRANSACTIONS]);
    expect(found.map((d) => d.merchant).sort()).toEqual(["Costco Business membership", "LinkedIn Recruiter Lite", "SiriusXM for Business", "Soundtrack Your Brand", "Waste Management"]);
    const by = (m: string) => found.find((d) => d.merchant === m)!;
    const cardOf = (m: string) => CARDS.find((c) => c.id === by(m).cardId)!;
    expect(by("Soundtrack Your Brand")).toMatchObject({ frequency: "monthly", amountType: "fixed" });
    expect(cardOf("Soundtrack Your Brand").propertyCode).toBe("MIA-RBY");
    expect(by("Costco Business membership")).toMatchObject({ frequency: "annual", amountType: "fixed" });
    expect(cardOf("Costco Business membership").propertyCode).toBe("ORD-APT");
    expect(cardOf("SiriusXM for Business")).toMatchObject({ propertyCode: "NYC-MID", last4: "4821" });
    expect(by("LinkedIn Recruiter Lite").charges.every((c) => c.propertyCode === "GROUP")).toBe(true);
    expect(by("Soundtrack Your Brand").charges.at(-1)!.amount).toBe(34.99);
    expect(by("SiriusXM for Business").charges.at(-1)!.amount).toBe(29.95);
    expect(by("LinkedIn Recruiter Lite").charges.at(-1)!.amount).toBe(169.99);
    expect(by("Costco Business membership").charges.at(-1)!.amount).toBe(130);
  });

  it("needs at least three charges", () => {
    expect(detectRecurring([charge("2026-08-05", 34.99), charge("2026-09-05", 34.99)])).toHaveLength(0);
    expect(detectRecurring([charge("2026-08-05", 34.99), charge("2026-09-05", 34.99), charge("2026-10-05", 34.99)])).toHaveLength(1);
  });

  it("does not detect a 30-day interval when one charge is 6 days late", () => {
    expect(detectRecurring([charge("2026-07-05", 34.99), charge("2026-08-05", 34.99), charge("2026-09-11", 34.99), charge("2026-10-05", 34.99)])).toHaveLength(0);
  });

  it("detects Waste Management on interval alone, as variable", () => {
    const wm = detectRecurring([...CARD_CHARGE_ARCHIVE, ...CARD_TRANSACTIONS]).find((d) => d.merchant === "Waste Management")!;
    expect(wm).toMatchObject({ frequency: "monthly", amountType: "variable" });
    const amounts = wm.charges.map((c) => c.amount);
    expect(Math.max(...amounts) / Math.min(...amounts)).toBeGreaterThan(1.2);
    expect(detectRecurring([charge("2026-08-28", 400), charge("2026-09-28", 560), charge("2026-10-28", 470)])[0]).toMatchObject({ amountType: "variable" });
  });

  it("leaves out virtual cards, declined charges and keys marked not recurring", () => {
    const list = [charge("2026-08-05", 10), charge("2026-09-05", 10), charge("2026-10-05", 10)];
    expect(detectRecurring(list.map((c) => ({ ...c, cardId: "VC-X" })))).toHaveLength(0);
    expect(detectRecurring(list.map((c, i) => (i === 1 ? { ...c, status: "declined" } : c)))).toHaveLength(0);
    expect(detectRecurring(list, { exclude: new Set(["C-99::Acme Music"]) })).toHaveLength(0);
  });
});

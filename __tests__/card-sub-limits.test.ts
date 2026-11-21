import { describe, expect, it } from "vitest";
import { authorizeCardCharge } from "@/lib/logic/card-limits";
import { CARD_TRANSACTIONS } from "@/lib/seed/card";
import { CARD_LIMIT, CARD_SUB_LIMITS } from "@/lib/config/credit";

describe("card sub-limits", () => {
  it("declines a charge that would exceed the property sub-limit", () => {
    expect(authorizeCardCharge(5_000, { name: "Hotelify Airport", used: 21_000, limit: 25_000 }, { used: 100_000, limit: 500_000 })).toEqual({ approved: false, reason: "Over Hotelify Airport card sub-limit" });
    expect(authorizeCardCharge(3_000, { name: "Hotelify Airport", used: 21_000, limit: 25_000 }, { used: 100_000, limit: 500_000 })).toEqual({ approved: true });
  });

  it("declines over the company limit even within the sub-limit", () => {
    expect(authorizeCardCharge(5_000, { name: "Hotelify Midtown", used: 10_000, limit: 60_000 }, { used: 498_000, limit: 500_000 })).toEqual({ approved: false, reason: "Over the company card limit" });
  });

  it("seeds the Hotelify Airport decline with its reason", () => {
    const t = CARD_TRANSACTIONS.find((x) => x.id === "T-5007")!;
    expect(t).toMatchObject({ propertyCode: "ORD-APT", status: "declined", declineReason: "Over Hotelify Airport card sub-limit" });
    const used = CARD_TRANSACTIONS.filter((x) => x.propertyCode === "ORD-APT" && x.status !== "declined" && x.date >= "2026-10-01" && x.date < "2026-10-15").reduce((s, x) => s + x.amount, 0);
    expect(used + t.amount).toBeGreaterThan(CARD_SUB_LIMITS["ORD-APT"]);
  });

  it("sets sub-limits by revenue share that, with Group, sum to the $3M card limit", () => {
    expect(Object.values(CARD_SUB_LIMITS).reduce((a, b) => a + b, 0)).toBe(CARD_LIMIT);
    expect(CARD_SUB_LIMITS["MIA-RBY"]).toBeGreaterThan(CARD_SUB_LIMITS["DEN-LDO"]);
  });
});

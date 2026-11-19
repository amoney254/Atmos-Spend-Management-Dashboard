import { describe, expect, it } from "vitest";
import { authorizeCardCharge } from "@/lib/logic/card-limits";
import { CARD_TRANSACTIONS } from "@/lib/seed/card";
import { CARD_SUB_LIMITS } from "@/lib/config/credit";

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
    expect(t).toMatchObject({ propertyCode: "ORD-APT", status: "declined", declineReason: "Over Hotelify Airport card sub-limit", amount: 21_480 });
  });

  it("sets sub-limits by brand, with Group at $100,000", () => {
    expect(CARD_SUB_LIMITS).toEqual({ "Hotelify Grand": 60_000, "Hotelify Select": 40_000, "Hotelify Express": 25_000, Group: 100_000 });
  });
});

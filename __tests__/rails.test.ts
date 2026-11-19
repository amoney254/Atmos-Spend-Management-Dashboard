import { describe, expect, it } from "vitest";
import { groupOf, paymentLabel, railArrivalDate, railOf } from "@/lib/logic/rails";
import { achArrivalDate, addBusinessDays } from "@/lib/logic/business-days";
import { paymentFor } from "@/lib/stores/billpay-store";

describe("payment rails", () => {
  it("standard ACH keeps the existing label and arrival", () => {
    expect(paymentLabel({ method: "ach" })).toBe("ACH");
    expect(railOf({ method: "ach" })).toBe("ach-standard");
    expect(railArrivalDate("ach-standard", "2026-10-26")).toBe(achArrivalDate("2026-10-26"));
    expect(paymentFor(1000, "ach", "2026-10-26")).not.toHaveProperty("rail");
  });

  it("names and groups each rail, and FlexPay stays FlexPay", () => {
    expect(paymentLabel({ method: "ach", rail: "wire-international" })).toBe("International wire");
    expect(groupOf({ method: "ach", rail: "echeck" })).toBe("check");
    expect(groupOf({ method: "ach", rail: "wire-domestic" })).toBe("wire");
    expect(groupOf({ method: "flexpay60" })).toBe("flexpay");
    expect(paymentLabel({ method: "flexpay30" })).toBe("FlexPay 30");
    expect(railOf({ method: "flexpay30", rail: "ach-same-day" })).toBeNull();
  });

  it("dates arrival by rail in business days", () => {
    expect(railArrivalDate("ach-same-day", "2026-10-23")).toBe("2026-10-23");
    expect(railArrivalDate("wire-domestic", "2026-10-23")).toBe("2026-10-23");
    expect(railArrivalDate("wire-international", "2026-10-23")).toBe(addBusinessDays("2026-10-23", 2));
    expect(railArrivalDate("paper-check", "2026-10-23")).toBe(addBusinessDays("2026-10-23", 7));
    expect(paymentFor(1000, "ach", "2026-10-23", "paper-check").vendorArrivalDate).toBe(addBusinessDays("2026-10-23", 7));
  });
});

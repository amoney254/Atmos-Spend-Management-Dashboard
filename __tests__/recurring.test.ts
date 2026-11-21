import { describe, expect, it } from "vitest";
import { RECURRING_ITEMS } from "@/lib/seed/recurring";
import { VIRTUAL_CARDS } from "@/lib/seed/card";
import { annualRunRate, missedChargeOf, priceChangeOf, runRate } from "@/lib/logic/recurring";

const item = (id: string) => RECURRING_ITEMS.find((i) => i.id === id)!;

describe("recurring items", () => {
  it("has an item for every recurring virtual card", () => {
    const vcs = RECURRING_ITEMS.filter((i) => i.source === "virtual-card");
    expect(vcs).toHaveLength(VIRTUAL_CARDS.filter((c) => c.type === "virtual-recurring").length);
    expect(vcs.filter((i) => i.name === "Oracle Hospitality")).toHaveLength(7);
    expect(vcs.filter((i) => i.name === "Mews Systems")).toHaveLength(5);
    for (const m of ["Lighthouse", "Google Ads", "Meta Ads", "Microsoft 365", "Slack", "Adobe Creative Cloud", "DocuSign", "Zoom", "Canva"]) expect(vcs.some((i) => i.name === m)).toBe(true);
  });

  it("records the Opera Cloud price change at Midtown, $2,400 to $2,640", () => {
    const opera = item("RI-VC-OP-NYC-MID");
    expect(opera.priceChange).toEqual({ from: 2_400, to: 2_640, date: "2026-10-01" });
    expect(opera.chargesLast12Months.find((c) => c.date === "2026-10-01")).toMatchObject({ status: "declined", declineReason: "Over per-charge cap of $2,400.00" });
    expect(RECURRING_ITEMS.filter((i) => i.priceChange).map((i) => i.id)).toEqual(["RI-VC-OP-NYC-MID"]);
    expect(priceChangeOf([{ date: "2026-09-01", amount: 100 }, { date: "2026-10-01", amount: 105 }], "fixed")).toBeUndefined();
    expect(priceChangeOf([{ date: "2026-09-01", amount: 100 }, { date: "2026-10-01", amount: 140 }], "variable")).toBeUndefined();
  });

  it("records Zoom's missed charge, expected Oct 8", () => {
    expect(item("RI-VC-ZOOM").missedCharge).toEqual({ expectedDate: "2026-10-08" });
    expect(RECURRING_ITEMS.filter((i) => i.missedCharge).map((i) => i.id)).toEqual(["RI-VC-ZOOM"]);
    expect(missedChargeOf("2026-09-08", "monthly", "fixed", "2026-10-13")).toBeUndefined();
    expect(missedChargeOf("2026-09-08", "monthly", "fixed", "2026-10-14")).toEqual({ expectedDate: "2026-10-08" });
    expect(missedChargeOf("2026-09-08", "monthly", "variable", "2026-10-19")).toBeUndefined();
  });

  it("computes run rate as typical amount times charges a year", () => {
    expect(annualRunRate({ typicalAmount: 100, frequency: "monthly" })).toBe(1_200);
    expect(annualRunRate({ typicalAmount: 100, frequency: "quarterly" })).toBe(400);
    expect(annualRunRate({ typicalAmount: 100, frequency: "annual" })).toBe(100);
    expect(annualRunRate({ typicalAmount: 100, frequency: "weekly" })).toBe(5_200);
    expect(runRate([
      { typicalAmount: 34.99, frequency: "monthly", status: "active" },
      { typicalAmount: 130, frequency: "annual", status: "active" },
      { typicalAmount: 50, frequency: "quarterly", status: "active" },
      { typicalAmount: 10, frequency: "weekly", status: "active" },
      { typicalAmount: 999, frequency: "monthly", status: "ended" },
    ])).toBe(419.88 + 130 + 200 + 520);
  });

  it("pays the phone stipend to 12 General Managers and the Executive Chef", () => {
    const s = item("RI-STIPEND-PHONE");
    expect(s.employeeIds).toHaveLength(13);
    expect(s.employeeIds).toContain("u-ortiz");
    expect(s).toMatchObject({ perPersonAmount: 75, typicalAmount: 975, frequency: "monthly", nextExpected: { date: "2026-11-06", amount: 975 } });
  });
});

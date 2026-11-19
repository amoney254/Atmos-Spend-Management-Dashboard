import { describe, expect, it } from "vitest";
import { achArrivalDate, achSendDate, addBusinessDays, BANK_HOLIDAYS, canCancelBefore, defaultPayDate, isAfterAchCutoff, isBusinessDay, nextBusinessDay, subtractBusinessDays } from "@/lib/logic/business-days";

describe("business days", () => {
  it("excludes weekends", () => {
    expect(isBusinessDay("2026-10-17")).toBe(false); // Saturday
    expect(isBusinessDay("2026-10-18")).toBe(false); // Sunday
    expect(isBusinessDay("2026-10-19")).toBe(true); // Monday
  });

  it.each(BANK_HOLIDAYS.map((d) => [d]))("excludes the holiday %s", (d) => {
    expect(isBusinessDay(d)).toBe(false);
  });

  it("finds the next business day", () => {
    expect(nextBusinessDay("2026-10-19")).toBe("2026-10-19");
    expect(nextBusinessDay("2026-10-17")).toBe("2026-10-19");
    expect(nextBusinessDay("2026-12-25")).toBe("2026-12-28");
    expect(nextBusinessDay("2027-01-01")).toBe("2027-01-04");
  });

  it("adds business days across Thanksgiving", () => {
    expect(addBusinessDays("2026-11-25", 1)).toBe("2026-11-27");
    expect(addBusinessDays("2026-11-25", 2)).toBe("2026-11-30");
    expect(addBusinessDays("2026-11-24", 3)).toBe("2026-11-30");
  });

  it("subtracts business days", () => {
    expect(subtractBusinessDays("2026-10-28", 2)).toBe("2026-10-26");
    expect(subtractBusinessDays("2026-11-30", 2)).toBe("2026-11-25");
  });

  it("applies the 3:00 PM ET ACH cutoff", () => {
    expect(isAfterAchCutoff(new Date("2026-10-19T14:59:00-04:00"))).toBe(false);
    expect(isAfterAchCutoff(new Date("2026-10-19T15:00:00-04:00"))).toBe(true);
    expect(achSendDate(new Date("2026-10-19T14:30:00-04:00"))).toBe("2026-10-19");
    expect(achSendDate(new Date("2026-10-19T15:30:00-04:00"))).toBe("2026-10-20");
    // Friday after cutoff goes Monday; Wednesday before Thanksgiving goes Friday.
    expect(achSendDate(new Date("2026-10-23T16:00:00-04:00"))).toBe("2026-10-26");
    expect(achSendDate(new Date("2026-11-25T15:10:00-05:00"))).toBe("2026-11-27");
    // Cutoff is Eastern even when the instant is expressed in UTC.
    expect(achSendDate(new Date("2026-10-19T19:30:00Z"))).toBe("2026-10-20");
  });

  it("arrives two business days after the pay date", () => {
    expect(achArrivalDate("2026-10-26")).toBe("2026-10-28");
    expect(achArrivalDate("2026-11-24")).toBe("2026-11-27");
  });

  it("defaults the pay date to two business days before the due date", () => {
    const now = new Date("2026-10-19T09:00:00-04:00");
    expect(defaultPayDate("2026-10-28", now)).toBe("2026-10-26");
    expect(defaultPayDate("2026-10-20", now)).toBe("2026-10-19");
    expect(defaultPayDate("2026-10-12", now)).toBe("2026-10-19");
  });

  it("lets a payment be cancelled until 3 PM ET on its pay date", () => {
    expect(canCancelBefore("2026-10-22", new Date("2026-10-19T09:00:00-04:00"))).toBe(true);
    expect(canCancelBefore("2026-10-22", new Date("2026-10-22T14:00:00-04:00"))).toBe(true);
    expect(canCancelBefore("2026-10-22", new Date("2026-10-22T15:01:00-04:00"))).toBe(false);
  });
});

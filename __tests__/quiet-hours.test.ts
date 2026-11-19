import { describe, expect, it } from "vitest";
import { deliveryTime, inQuietHours } from "@/lib/logic/quiet-hours";

const quiet = { enabled: true, start: "21:00", end: "07:00", timeZone: "America/New_York" };

describe("quiet hours", () => {
  const tenPm = new Date("2026-10-19T22:00:00-04:00");

  it("holds a non-urgent SMS at 10:00 PM ET until 7:00 AM", () => {
    expect(inQuietHours(tenPm, quiet)).toBe(true);
    expect(deliveryTime(tenPm, "sms", false, quiet).toISOString()).toBe(new Date("2026-10-20T07:00:00-04:00").toISOString());
  });

  it("sends an urgent SMS right away", () => {
    expect(deliveryTime(tenPm, "sms", true, quiet)).toEqual(tenPm);
  });

  it("never holds email or in-app, and holds after midnight until the same morning", () => {
    expect(deliveryTime(tenPm, "email", false, quiet)).toEqual(tenPm);
    expect(deliveryTime(tenPm, "inApp", false, quiet)).toEqual(tenPm);
    const twoAm = new Date("2026-10-20T02:00:00-04:00");
    expect(deliveryTime(twoAm, "push", false, quiet).toISOString()).toBe(new Date("2026-10-20T07:00:00-04:00").toISOString());
  });

  it("sends during the day", () => {
    const noon = new Date("2026-10-19T12:00:00-04:00");
    expect(deliveryTime(noon, "slack", false, quiet)).toEqual(noon);
  });
});

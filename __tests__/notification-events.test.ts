import { describe, expect, it, beforeEach } from "vitest";
import { eventsFor } from "@/lib/config/notification-events";
import { USERS } from "@/lib/seed/users";
import { userFacts, USER_NOTIFICATION_PREFS } from "@/lib/seed/notifications";
import { channelsFor, eventsForUser, resetNotificationStores } from "@/lib/notifications-store";

describe("notification events by audience", () => {
  beforeEach(() => resetNotificationStores());
  const ids = (userId: string) => eventsForUser(userId).map((e) => e.id);

  it("Amanda sees the BillPay approval, banking and connection events but not new invoice drafts", () => {
    const mine = ids("u-amanda");
    for (const id of ["bill-approval", "bill-reminder", "balance-low", "daily-limit", "connection-degraded", "sage-pending"]) expect(mine).toContain(id);
    expect(mine).not.toContain("bill-draft");
  });

  it("an AP Manager sees new invoice drafts", () => {
    expect(ids("u-priya")).toContain("bill-draft");
  });

  it("a General Manager sees sub-limit events, only for their own property", () => {
    const luis = USERS.find((u) => u.id === "u-luis")!;
    expect(eventsFor(luis, userFacts(luis.id)).map((e) => e.id)).toContain("sub-limit");
    expect(USER_NOTIFICATION_PREFS["u-luis"].propertyScope).toEqual(["MIA-RBY"]);
    expect(ids("u-jordan")).not.toContain("sub-limit");
  });

  it("required events are always on by email and in-app", () => {
    for (const u of USERS) for (const id of ["security", "legal"]) expect(channelsFor(u.id, id)).toEqual(expect.arrayContaining(["email", "inApp"]));
  });
});

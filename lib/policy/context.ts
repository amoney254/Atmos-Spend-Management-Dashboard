import type { CardTransaction, Expense } from "@/lib/types";
import type { PolicyItem } from "./types";
import type { PolicyContext } from "./evaluate";
import { addDays } from "@/lib/dates";
import { TODAY } from "@/lib/seed/now";
import { PROPERTIES } from "@/lib/seed/properties";
import { IRS_MILEAGE_RATE } from "@/lib/config/policy";
import { ADP_EMPLOYEES, CALENDAR_CONNECTED, CALENDAR_TRIPS, GROUP_EVENTS, ITEM_DETAILS, OTHER_CITIES, PRIOR_APPROVALS, PROPERTY_LOCATIONS, type CalendarTrip, type ItemDetails } from "@/lib/seed/policy-context";

export function txnItem(t: CardTransaction, details: ItemDetails | undefined): PolicyItem {
  return { kind: "card", id: t.id, date: t.date, merchant: t.merchant, mcc: t.mcc, category: t.category, amount: t.amount, personId: t.cardholderId, personName: t.cardholderName, propertyCode: t.propertyCode, receipt: t.receipt && details?.itemizedReceipt !== false, submittedAt: null };
}

/** Expenses are submitted 0–3 days after the purchase. */
export function expenseItem(e: Expense): PolicyItem {
  const lag = Number(e.id.replace(/\D/g, "")) % 4;
  return { kind: "expense", id: e.id, date: e.date, merchant: e.merchant, mcc: null, category: e.category, amount: e.amount, personId: e.employeeId, personName: e.employeeName, propertyCode: e.propertyCode, receipt: e.receipt === "attached", submittedAt: addDays(e.date, lag) };
}

export function buildPolicyContext(scope: "card" | "expense", live: { details?: Record<string, ItemDetails>; trips?: CalendarTrip[] } = {}): PolicyContext {
  return {
    today: TODAY,
    scopeLabel: scope === "card" ? "Card policy" : "Expense policy",
    employees: ADP_EMPLOYEES,
    groups: GROUP_EVENTS,
    propertyLocations: PROPERTY_LOCATIONS,
    otherCities: OTHER_CITIES,
    propertyNames: Object.fromEntries(PROPERTIES.map((p) => [p.code, p.name])),
    calendarConnected: CALENDAR_CONNECTED,
    trips: live.trips ?? CALENDAR_TRIPS,
    details: live.details ?? ITEM_DETAILS,
    approvals: PRIOR_APPROVALS,
    mileageRate: IRS_MILEAGE_RATE,
  };
}

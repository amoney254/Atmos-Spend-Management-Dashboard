import type { SageData, SagePeriod } from "@/lib/types";
import { CHART_OF_ACCOUNTS } from "./chart-of-accounts";
import { PROPERTIES } from "./properties";
import { BASE_VENDORS } from "./vendors";

// Sage Intacct is the source of truth for the chart of accounts, locations
// (one per property), vendors and accounting periods.

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export const SAGE_PERIODS: SagePeriod[] = MONTHS.map((m, i) => {
  const id = `2026-${String(i + 1).padStart(2, "0")}`;
  const closed = i < 9;
  return { id, name: `${m} 2026`, status: closed ? "closed" : "open", closedAt: closed ? `2026-${String(i + 2).padStart(2, "0")}-02T17:00:00-04:00` : undefined };
});

export const SAGE: SageData = {
  accounts: CHART_OF_ACCOUNTS,
  locations: PROPERTIES.map((p) => ({ id: p.code, name: p.name, active: true })),
  // Vendors pending approval in Atmos don't exist in Sage yet.
  vendors: BASE_VENDORS.filter((v) => v.status !== "pending-approval").map((v) => ({ id: v.id, name: v.name, active: v.status === "active" })),
  periods: SAGE_PERIODS,
};

export function firstOpenPeriod(periods: SagePeriod[] = SAGE_PERIODS): string {
  return periods.find((p) => p.status === "open")?.id ?? "2026-10";
}

/** Posting period for a date: its own month when open, otherwise the first open period. */
export function postingPeriodFor(date: string, periods: SagePeriod[] = SAGE_PERIODS): string {
  const month = date.slice(0, 7);
  const p = periods.find((x) => x.id === month);
  return p && p.status === "open" ? month : month > firstOpenPeriod(periods) ? month : firstOpenPeriod(periods);
}

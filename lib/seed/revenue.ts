import type { Brand, PropertyCode } from "@/lib/types";
import type { ISODate } from "@/lib/dates";
import { RESERVE_FUNDING_DAY, RESERVE_FUNDING_RATE } from "@/lib/config/banking";
import { nextBusinessDay } from "@/lib/logic/business-days";
import { fromCents, toCents } from "@/lib/logic/money";
import { PROPERTIES, OCTOBER_PACE_SEED } from "./properties";

// Total revenue by property and month, as booked in Sage Intacct. Reserve funding is a
// share of the prior month's total.

/** Total revenue (rooms, F&B, other) per occupied room, by brand. */
const REVENUE_PER_OCCUPIED_ROOM: Record<Brand, number> = { "Hotelify Grand": 395, "Hotelify Select": 290, "Hotelify Express": 205 };

export function daysIn(month: string): number {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Total revenue by month as booked in Sage Intacct, "YYYY-MM" → dollars, Jan–Oct 2026. */
export const REVENUE_BY_MONTH: Record<PropertyCode, Record<string, number>> = Object.fromEntries(
  PROPERTIES.map((p) => [p.code, Object.fromEntries(Object.entries({ ...p.occupancyByMonth, "2026-10": OCTOBER_PACE_SEED[p.code] }).map(([month, occ]) => [month, Math.round(p.rooms * daysIn(month) * (occ / 100) * REVENUE_PER_OCCUPIED_ROOM[p.brand])]))])
) as Record<PropertyCode, Record<string, number>>;

/** Reserve funding for a month: RESERVE_FUNDING_RATE of the prior month's total revenue. */
export function reserveFundingAmount(code: PropertyCode, month: string): number {
  const [y, m] = month.split("-").map(Number);
  const prior = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
  return fromCents(Math.round(toCents(REVENUE_BY_MONTH[code][prior] ?? 0) * RESERVE_FUNDING_RATE));
}

export function reserveFundingDate(month: string): ISODate {
  return nextBusinessDay(`${month}-${String(RESERVE_FUNDING_DAY).padStart(2, "0")}`);
}


import type { Department, Property, PropertyCode } from "@/lib/types";
import type { ISODate } from "@/lib/dates";
import { mulberry32, range } from "./rng";
import { OCTOBER_PACE_SEED, PROPERTIES, SEASON_CURVE } from "./properties";

// Seed-only spend plan (design/NUMBERS.md). Each property spends its budget
// per occupied room (±4% a month), split between the card and invoices by
// department. The card and invoice generators draw from this plan, so cost
// per occupied room stays within ±10% of budget and monthly spend follows
// each property's occupancy.

/** Share of each department's spend that goes on the card; the rest arrives as invoices. */
export const CARD_SHARE: Record<Department, number> = { fnb: 0.2, rooms: 0.18, pom: 0.3, ag: 0.15, sm: 0.2, its: 0.25, utilities: 0, nonop: 0, capex: 0 };
/** Express hotels buy more rooms supplies on the card (limited F&B, no purchasing team). */
export const EXPRESS_ROOMS_CARD_SHARE = 0.25;

export function cardShare(p: Pick<Property, "brand">, dept: Department): number {
  return dept === "rooms" && p.brand === "Hotelify Express" ? EXPRESS_ROOMS_CARD_SHARE : CARD_SHARE[dept];
}

/** Occupancy for a date: closed months from Sage Intacct statistics, October from the seed's pace, late 2025 from the market curve. */
export function occupancyOn(p: Property, date: ISODate): number {
  const month = date.slice(0, 7);
  if (p.occupancyByMonth[month] !== undefined) return p.occupancyByMonth[month];
  if (month === "2026-10") return OCTOBER_PACE_SEED[p.code];
  const m = Number(month.slice(5)) - 1;
  return p.typicalOccupancyOctober + SEASON_CURVE[p.code][m];
}

export function roomNightsOn(p: Property, date: ISODate): number {
  return (p.rooms * occupancyOn(p, date)) / 100;
}

const NOISE = new Map<string, number>();
/** A steady ±4% per property and month, so months differ a little beyond occupancy. */
export function monthNoise(code: PropertyCode, month: string): number {
  const key = `${code}:${month}`;
  if (!NOISE.has(key)) {
    let h = 2166136261;
    for (const c of key) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    NOISE.set(key, range(mulberry32(h >>> 0), 0.96, 1.04));
  }
  return NOISE.get(key)!;
}

/** Planned spend for one property, day and department, split card / invoices. */
export function plannedSpend(p: Property, date: ISODate, dept: Department): { card: number; invoices: number } {
  const total = (p.budgetCostPerOccupiedRoom[dept] ?? 0) * roomNightsOn(p, date) * monthNoise(p.code, date.slice(0, 7));
  const share = cardShare(p, dept);
  return { card: total * share, invoices: total * (1 - share) };
}

export const PLAN_DEPARTMENTS: Department[] = ["fnb", "rooms", "utilities", "pom", "ag", "sm", "its", "nonop"];

/** Planned spend for a property over a date range (inclusive), by source. */
export function plannedRange(p: Property, start: ISODate, end: ISODate, depts: Department[] = PLAN_DEPARTMENTS): { card: number; invoices: number } {
  let card = 0;
  let invoices = 0;
  for (let d = start; d <= end; ) {
    for (const dept of depts) {
      const x = plannedSpend(p, d, dept);
      card += x.card;
      invoices += x.invoices;
    }
    const t = new Date(`${d}T12:00:00Z`);
    t.setUTCDate(t.getUTCDate() + 1);
    d = t.toISOString().slice(0, 10);
  }
  return { card, invoices };
}

export const PROPERTY_LIST = PROPERTIES;

import type { Department, Property, PropertyOwner } from "@/lib/types";
import { mulberry32, range } from "./rng";
import { PROPERTIES } from "./properties";
import { BILLS, VENDORS } from "./bills";
import { CARD_TRANSACTIONS } from "./card";
import { EXPENSES } from "./expenses";
import { spendRecords, type SpendSource } from "@/lib/logic/spend";
import { fromCents, toCents } from "@/lib/logic/money";

// Monthly operating spend per property (and Group-only costs), by source and
// USALI department, Oct 2025 – Sep 2026. Aug and Sep 2026 are summed from the
// detailed bills, card transactions and expenses; earlier months follow each
// property's occupancy from the same base. October 2026 is always computed
// from the records.

export const HISTORY_MONTHS = ["2025-10", "2025-11", "2025-12", "2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09"];
const RECORD_MONTHS = ["2026-08", "2026-09"];

export type MonthSpend = { month: string; bills: number; card: number; expenses: number; byDepartment: Partial<Record<Department, number>> };

/**
 * Occupancy for a closed month, from Sage Intacct statistical accounts: 2026
 * from the monthly statistics, late 2025 from last year's. Atmos isn't
 * connected to a PMS, so the open month has none.
 */
export function occupancyForMonth(p: Property, month: string): number {
  if (p.occupancyByMonth[month] !== undefined) return p.occupancyByMonth[month];
  if (month === "2025-10") return p.occupancySameMonthLastYear;
  if (month === "2025-11") return Math.round((p.typicalOccupancyOctober - 5) * 10) / 10;
  if (month === "2025-12") return Math.round((p.typicalOccupancyOctober - 8) * 10) / 10;
  return p.typicalOccupancyOctober;
}

function lastDay(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`;
}

const SOURCE_KEY: Record<SpendSource, "bills" | "card" | "expenses"> = { bill: "bills", card: "card", expense: "expenses" };

function fromRecords(owner: PropertyOwner, month: string): MonthSpend {
  const vendorName = (id: string | null) => VENDORS.find((v) => v.id === id)?.name ?? "";
  const recs = spendRecords({ bills: BILLS, txns: CARD_TRANSACTIONS, expenses: EXPENSES, vendorName }, `${month}-01`, lastDay(month)).filter((r) => !r.capex && r.owner === owner);
  const cents = { bills: 0, card: 0, expenses: 0 };
  const dept: Partial<Record<Department, number>> = {};
  for (const r of recs) {
    cents[SOURCE_KEY[r.source]] += toCents(r.amount);
    dept[r.department] = (dept[r.department] ?? 0) + toCents(r.amount);
  }
  return { month, bills: fromCents(cents.bills), card: fromCents(cents.card), expenses: fromCents(cents.expenses), byDepartment: Object.fromEntries(Object.entries(dept).map(([k, v]) => [k, fromCents(v!)])) };
}

function build(owner: PropertyOwner, index: number): MonthSpend[] {
  const actual = RECORD_MONTHS.map((m) => fromRecords(owner, m));
  const p = owner === "GROUP" ? null : PROPERTIES.find((x) => x.code === owner)!;
  const baseOcc = p ? (occupancyForMonth(p, "2026-08") + occupancyForMonth(p, "2026-09")) / 2 : 1;
  const avg = (f: (m: MonthSpend) => number) => (f(actual[0]) + f(actual[1])) / 2;
  const depts = [...new Set(actual.flatMap((a) => Object.keys(a.byDepartment)))] as Department[];
  const r = mulberry32(14_400 + index * 19);
  return HISTORY_MONTHS.map((month) => {
    const done = actual.find((a) => a.month === month);
    if (done) return done;
    const factor = (p ? occupancyForMonth(p, month) / baseOcc : 1) * range(r, 0.93, 1.07);
    const scale = (v: number) => Math.round(v * factor * 100) / 100;
    // Departments carry the bills + card + expenses total in the same proportions as Aug–Sep.
    const bills = scale(avg((m) => m.bills));
    const card = scale(avg((m) => m.card));
    const expenses = scale(avg((m) => m.expenses));
    const total = bills + card + expenses;
    const deptBase = depts.map((d) => avg((m) => m.byDepartment[d] ?? 0));
    const deptSum = deptBase.reduce((a, b) => a + b, 0) || 1;
    let left = toCents(total);
    const byDepartment: Partial<Record<Department, number>> = {};
    depts.forEach((d, i) => {
      const c = i === depts.length - 1 ? left : Math.round((toCents(total) * deptBase[i]) / deptSum);
      left -= c;
      byDepartment[d] = fromCents(c);
    });
    return { month, bills, card, expenses, byDepartment };
  });
}

/** Monthly spend history per property, plus "GROUP" for Group-only costs. */
export const SPEND_HISTORY: Record<PropertyOwner, MonthSpend[]> = Object.fromEntries([...PROPERTIES.map((p, i) => [p.code, build(p.code, i)]), ["GROUP", build("GROUP", 99)]]) as Record<PropertyOwner, MonthSpend[]>;

export function monthTotal(m: MonthSpend): number {
  return fromCents(toCents(m.bills) + toCents(m.card) + toCents(m.expenses));
}

import { LAST_CLOSED_MONTH } from "@/lib/seed/properties";
import type { Bill, BillStatus, Department, PaymentMethod, PropertyCode, Vendor } from "@/lib/types";
import { addDays, diffDays, type ISODate } from "@/lib/dates";
import { TODAY } from "@/lib/seed/now";
import { fromCents, toCents } from "@/lib/logic/money";
import { currentApproverId } from "@/lib/logic/approvals";
import { PROPERTIES, propertyByCode } from "./properties";
import { OPERATING_DEPARTMENTS } from "@/lib/config/usali";

export const STATUS_LABEL: Record<BillStatus, string> = {
  draft: "Draft",
  "needs-approval": "Needs approval",
  scheduled: "Scheduled",
  processing: "Processing",
  paid: "Paid",
  "sent-back": "Sent back",
  failed: "Failed",
  void: "Void",
};

export const METHOD_LABEL: Record<PaymentMethod, string> = { ach: "ACH", flexpay30: "FlexPay 30", flexpay60: "FlexPay 60" };

export const OPEN_STATUSES: BillStatus[] = ["draft", "needs-approval", "scheduled", "processing", "sent-back", "failed"];
export const UNPAID_STATUSES: BillStatus[] = ["needs-approval", "scheduled", "processing", "sent-back", "failed"];

/** Property codes a bill touches (its property, or every split). */
export function billPropertyCodes(bill: Pick<Bill, "propertyCode" | "allocation">): PropertyCode[] {
  if (bill.propertyCode) return [bill.propertyCode];
  return bill.allocation?.splits.map((s) => s.propertyCode) ?? [];
}

/** The bill's amount attributable to one property. */
export function billAmountFor(bill: Pick<Bill, "propertyCode" | "allocation" | "total">, code: PropertyCode): number {
  if (bill.propertyCode) return bill.propertyCode === code ? bill.total : 0;
  return bill.allocation?.splits.find((s) => s.propertyCode === code)?.amount ?? 0;
}

/** Amount of the bill inside the scope (whole bill when scope is all properties). */
export function billAmountInScope(bill: Pick<Bill, "propertyCode" | "allocation" | "total">, scope: string | null): number {
  if (!scope) return bill.total;
  return billAmountFor(bill, scope as PropertyCode);
}

export function billInScope(bill: Pick<Bill, "propertyCode" | "allocation">, scope: string | null): boolean {
  if (!scope) return true;
  return billPropertyCodes(bill).includes(scope as PropertyCode);
}

export function billsForProperty(bills: Bill[], scope: string | null): Bill[] {
  return scope ? bills.filter((b) => billInScope(b, scope)) : bills;
}

export function billPropertyLabel(bill: Pick<Bill, "propertyCode" | "allocation">): string {
  if (bill.propertyCode) return propertyByCode(bill.propertyCode)?.name ?? bill.propertyCode;
  const n = bill.allocation?.splits.length ?? 0;
  return `Portfolio · ${n} properties`;
}

export function billsNeedingApprovalBy(bills: Bill[], userId: string): Bill[] {
  return bills.filter((b) => currentApproverId(b) === userId);
}

export function isOverdue(bill: Pick<Bill, "dueDate" | "status">, today: ISODate = TODAY): boolean {
  return UNPAID_STATUSES.includes(bill.status) && bill.dueDate < today;
}

export type DueBucket = "overdue" | "next7" | "next30" | "later";

export function dueBucket(due: ISODate, today: ISODate = TODAY): DueBucket {
  const d = diffDays(today, due);
  if (d < 0) return "overdue";
  if (d <= 7) return "next7";
  if (d <= 30) return "next30";
  return "later";
}

export function sum(values: number[]): number {
  return fromCents(values.reduce((s, v) => s + toCents(v), 0));
}

export function vendorOf(bill: Pick<Bill, "vendorId">, vendors: Vendor[]): Vendor | undefined {
  return bill.vendorId ? vendors.find((v) => v.id === bill.vendorId) : undefined;
}

/** Bills that count as cost for a period (everything except drafts and voids). */
export function isCostBill(b: Pick<Bill, "status">): boolean {
  return b.status !== "draft" && b.status !== "void";
}

/** Occupied room nights for a scope in the last closed month (September), from Sage Intacct statistical accounts. */
export function occupiedRoomNights(scope: string | null): number {
  const props = scope ? PROPERTIES.filter((p) => p.code === scope) : PROPERTIES;
  return props.reduce((s, p) => s + p.occupiedRoomNightsClosedMonth, 0);
}

/**
 * Cost per occupied room for a closed month = non-capex bill totals for the
 * scope and month ÷ occupied room nights for the same scope and month.
 */
export function costPerOccupiedRoom(bills: Bill[], scope: string | null, period: string, departments: Department[] = OPERATING_DEPARTMENTS): number {
  const cost = sum(
    bills
      .filter((b) => isCostBill(b) && b.period === period && departments.includes(b.department) && b.department !== "capex" && billInScope(b, scope))
      .map((b) => billAmountInScope(b, scope))
  );
  const orn = occupiedRoomNights(scope);
  return orn > 0 ? cost / orn : 0;
}

/** Budgeted cost per occupied room for a scope, weighted by occupied room nights in the last closed month. */
export function budgetCostPerOccupiedRoom(scope: string | null, departments: Department[] = OPERATING_DEPARTMENTS): number {
  const props = scope ? PROPERTIES.filter((p) => p.code === scope) : PROPERTIES;
  const orn = props.reduce((s, p) => s + p.occupiedRoomNightsClosedMonth, 0);
  if (orn === 0) return 0;
  const total = props.reduce((s, p) => s + departments.reduce((d, dept) => d + (p.budgetCostPerOccupiedRoom[dept] ?? 0), 0) * p.occupiedRoomNightsClosedMonth, 0);
  return total / orn;
}

/** Last day of the last month closed in Sage Intacct; occupancy statistics stop here. */
export const LAST_CLOSED_DAY: ISODate = `${LAST_CLOSED_MONTH}-30`;

/** Last night with a completed stay as of SEED_NOW. */
export const LAST_COMPLETED_NIGHT = addDays(TODAY, -1);

/** Seeded bill history starts here. */
export const BILL_HISTORY_START = "2026-08-01";

/** Occupied room nights for a scope over the closed days of a date range, from Sage Intacct statistical accounts. */
export function occupiedRoomNightsForRange(scope: string | null, start: ISODate, end: ISODate): number {
  const props = scope ? PROPERTIES.filter((p) => p.code === scope) : PROPERTIES;
  const last = end > LAST_CLOSED_DAY ? LAST_CLOSED_DAY : end;
  if (last < start) return 0;
  let total = 0;
  for (const p of props) for (let d = start; d <= last; d = addDays(d, 1)) total += (p.rooms * (p.occupancyByMonth[d.slice(0, 7)] ?? p.typicalOccupancyOctober)) / 100;
  return Math.round(total);
}

/**
 * Cost per occupied room over the closed part of a date range: non-capex
 * bills invoiced in those days (bill history starts Aug 1) ÷ occupied room
 * nights for the same days. A range with no closed days (month to date) uses
 * the last closed month. `start`/`end` report the period actually used.
 */
export function costPerOccupiedRoomForRange(bills: Bill[], scope: string | null, start: ISODate, end: ISODate): { cost: number; orn: number; value: number; budget: number; start: ISODate; end: ISODate } {
  let s = start < BILL_HISTORY_START ? BILL_HISTORY_START : start;
  let e = end > LAST_CLOSED_DAY ? LAST_CLOSED_DAY : end;
  if (e < s) {
    s = `${LAST_CLOSED_MONTH}-01`;
    e = LAST_CLOSED_DAY;
  }
  const cost = sum(bills.filter((b) => isCostBill(b) && b.department !== "capex" && b.invoiceDate >= s && b.invoiceDate <= e && billInScope(b, scope)).map((b) => billAmountInScope(b, scope)));
  const orn = occupiedRoomNightsForRange(scope, s, e);
  return { cost, orn, value: orn > 0 ? cost / orn : 0, budget: budgetCostPerOccupiedRoom(scope), start: s, end: e };
}

export function nextDays(n: number, today: ISODate = TODAY): { start: ISODate; end: ISODate } {
  return { start: today, end: addDays(today, n) };
}

/** The outlet a bill is coded to (an accounting dimension), if any. */
export function outletName(bill: Pick<Bill, "propertyCode" | "outletId">): string | null {
  if (!bill.propertyCode || !bill.outletId) return null;
  return propertyByCode(bill.propertyCode)?.outlets.find((o) => o.id === bill.outletId)?.name ?? null;
}

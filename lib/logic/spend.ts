import type { Bill, CardTransaction, Department, Expense, PropertyOwner } from "@/lib/types";
import type { ISODate } from "@/lib/dates";
import { CAPEX_GL } from "./routing";

// Operating spend by property, from three sources. One definition used by the
// Properties pages and the spend history seed, so they always agree:
// - Bills by invoice date, excluding draft, void and sent-back.
// - Card transactions by date, pending or cleared (not declined), physical and virtual.
// - Out-of-pocket expenses by date. Card-sourced expenses are already card spend.
// Allocated bills and allocated virtual-card charges count by each property's
// share; Group-only costs belong to "GROUP". Capex (GL 1610, 1620) is flagged
// so it can be kept out of spend and shown on its own.

export type SpendSource = "bill" | "card" | "expense";

export type SpendRecord = {
  id: string;
  source: SpendSource;
  date: ISODate;
  owner: PropertyOwner;
  amount: number;
  department: Department;
  gl: string | null;
  /** Vendor or merchant. */
  name: string;
  capex: boolean;
};

const EXCLUDED_BILL_STATUSES = new Set(["draft", "void", "sent-back"]);

const EXPENSE_DEPARTMENT: Record<string, Department> = {
  "Food and beverage": "fnb",
  "Maintenance and repairs": "pom",
  "Guest amenities": "rooms",
  "Cleaning and janitorial": "rooms",
  "Laundry and linen": "rooms",
  Advertising: "sm",
  "Printing and collateral": "sm",
  Software: "its",
};

export function expenseDepartment(category: string): Department {
  return EXPENSE_DEPARTMENT[category] ?? "ag";
}

export function isCapexGl(gl: string | null | undefined): boolean {
  return !!gl && CAPEX_GL.includes(gl);
}

function inRange(date: ISODate, start: ISODate, end: ISODate) {
  return date >= start && date <= end;
}

export function billCounts(b: Bill): boolean {
  return !EXCLUDED_BILL_STATUSES.has(b.status);
}

export function txnCounts(t: CardTransaction): boolean {
  return t.status !== "declined";
}

export function spendRecords(input: { bills: Bill[]; txns: CardTransaction[]; expenses: Expense[]; vendorName: (id: string | null) => string }, start: ISODate, end: ISODate): SpendRecord[] {
  const out: SpendRecord[] = [];
  for (const b of input.bills) {
    if (!billCounts(b) || !inRange(b.invoiceDate, start, end)) continue;
    const base = { source: "bill" as const, date: b.invoiceDate, department: b.department, gl: b.glAccount, name: input.vendorName(b.vendorId), capex: isCapexGl(b.glAccount) };
    if (b.allocation && b.allocation.splits.length > 1) for (const s of b.allocation.splits) out.push({ ...base, id: b.id, owner: s.propertyCode, amount: s.amount });
    else out.push({ ...base, id: b.id, owner: b.propertyCode ?? "GROUP", amount: b.total });
  }
  for (const t of input.txns) {
    if (!txnCounts(t) || !inRange(t.date, start, end)) continue;
    const base = { source: "card" as const, date: t.date, department: t.department, gl: t.glAccount, name: t.merchant, capex: isCapexGl(t.glAccount) };
    if (t.allocationSplits) for (const s of t.allocationSplits) out.push({ ...base, id: t.id, owner: s.propertyCode, amount: s.amount });
    else out.push({ ...base, id: t.id, owner: t.propertyCode, amount: t.amount });
  }
  for (const e of input.expenses) {
    if (e.source !== "out-of-pocket" || !inRange(e.date, start, end)) continue;
    out.push({ id: e.id, source: "expense", date: e.date, owner: e.propertyCode, amount: e.amount, department: expenseDepartment(e.category), gl: null, name: e.merchant, capex: false });
  }
  return out;
}

/** Sum in integer cents. */
export function sumAmounts(records: { amount: number }[]): number {
  return Math.round(records.reduce((s, r) => s + Math.round(r.amount * 100), 0)) / 100;
}

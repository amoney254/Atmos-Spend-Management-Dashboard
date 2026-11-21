import type { Bill, FlexPayLoan, PropertyCode } from "@/lib/types";
import { loanForBill } from "@/lib/seed/flexpay-loans";
import { OVERDUE_FLEXPAY_BILL_IDS } from "@/lib/seed/bills";
import { flexPayAvailable, flexPayOutstanding, isOutstanding, type PropertyFlexPayRoom } from "@/lib/logic/flexpay";
import { fromCents, toCents } from "@/lib/logic/money";
import { FLEXPAY_SUB_LIMITS } from "@/lib/config/credit";
import { PROPERTIES } from "./properties";
import { billPropertyLabel } from "./bills";

/** UI name for a FlexPay, by its bill: "FlexPay · Otis Elevator OT-55102". */
export function flexPayLabel(l: Pick<FlexPayLoan, "invoiceNumber"> & Partial<Pick<FlexPayLoan, "billId">>, vendorName: string): string {
  if (l.billId?.startsWith("S-")) return `FlexPay · ${l.invoiceNumber}`;
  return `FlexPay · ${vendorName} ${l.invoiceNumber}`;
}

export const LOAN_STATUS_LABEL: Record<FlexPayLoan["status"], string> = { scheduled: "Scheduled", active: "Active", repaid: "Repaid", overdue: "Overdue" };

/** One FlexPay loan per bill paid or scheduled with FlexPay, derived from live bills. */
export function loansFromBills(bills: Bill[]): FlexPayLoan[] {
  return bills
    .map((b) => loanForBill(b, billPropertyLabel(b), OVERDUE_FLEXPAY_BILL_IDS))
    .filter((l): l is FlexPayLoan => l !== null)
    .sort((a, b) => a.repayDate.localeCompare(b.repayDate));
}

export function flexPaySummary(loans: FlexPayLoan[]) {
  return { outstanding: flexPayOutstanding(loans), available: flexPayAvailable(loans) };
}

export function loanForBillId(loans: FlexPayLoan[], billId: string): FlexPayLoan | undefined {
  return loans.find((l) => l.billId === billId);
}

/** FlexPay that paid a card statement (Make a Payment) rather than an invoice: one loan per property share. */
export function isStatementLoan(l: Pick<FlexPayLoan, "billId">): boolean {
  return l.billId.startsWith("S-");
}

/** The owner of a statement loan's share, from the Operating account that repays it. */
export function statementLoanOwner(l: Pick<FlexPayLoan, "repaymentAccountId">): PropertyCode | "GROUP" {
  return l.repaymentAccountId.replace("VA-OP-", "") as PropertyCode | "GROUP";
}

export type PropertyFlexPay = { code: PropertyCode; name: string; used: number; limit: number; available: number };

/** Open FlexPay balance per property against its sub-limit. Allocated bills count by each property's share. */
export function flexPayByProperty(loans: FlexPayLoan[], bills: Bill[]): Record<PropertyCode, PropertyFlexPay> {
  const byBill = new Map(bills.map((b) => [b.id, b]));
  const used = new Map<PropertyCode, number>();
  for (const l of loans) {
    if (!isOutstanding(l)) continue;
    if (isStatementLoan(l)) {
      const owner = statementLoanOwner(l);
      if (owner !== "GROUP") used.set(owner, (used.get(owner) ?? 0) + toCents(l.totalRepay));
      continue;
    }
    const b = byBill.get(l.billId);
    if (!b) continue;
    for (const [code, share] of billShares(b)) used.set(code, (used.get(code) ?? 0) + toCents(l.totalRepay) * share);
  }
  return Object.fromEntries(
    PROPERTIES.map((p) => {
      const u = fromCents(Math.round(used.get(p.code) ?? 0));
      const limit = FLEXPAY_SUB_LIMITS[p.brand];
      return [p.code, { code: p.code, name: p.name, used: u, limit, available: fromCents(toCents(limit) - toCents(u)) }];
    })
  ) as Record<PropertyCode, PropertyFlexPay>;
}

/** The property checks for a bill's FlexPay availability: each property it belongs to, with its share. */
export function flexPayRoomsForBill(bill: Bill, byProperty: Record<PropertyCode, PropertyFlexPay>, ownLoan?: FlexPayLoan): PropertyFlexPayRoom[] {
  return billShares(bill).map(([code, share]) => ({
    name: byProperty[code].name,
    available: byProperty[code].available,
    amount: fromCents(Math.round(toCents(bill.total) * share)),
    ownOutstanding: ownLoan ? fromCents(Math.round(toCents(ownLoan.totalRepay) * share)) : 0,
  }));
}

function billShares(b: Bill): [PropertyCode, number][] {
  if (b.allocation && b.allocation.splits.length > 1) return b.allocation.splits.map((s) => [s.propertyCode, s.amount / b.total]);
  return b.propertyCode ? [[b.propertyCode, 1]] : [];
}

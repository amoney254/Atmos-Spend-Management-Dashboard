"use client";

import { useMemo } from "react";
import type { Bill, CardTransaction, FlexPayLoan, LedgerEntry, PropertyCode, PropertyOwner } from "@/lib/types";
import { flexPayByProperty, loansFromBills } from "@/lib/data/flexpay";
import { payingAccountFor, scheduledFlows } from "@/lib/data/banking";
import { canPayFrom } from "@/lib/logic/routing";
import { TODAY } from "@/lib/seed/now";
import { buildLedger } from "@/lib/data/ledger";
import { flexPayAvailable, flexPayOutstanding } from "@/lib/logic/flexpay";
import { CARD_LIMIT, CARD_SUB_LIMITS } from "@/lib/config/credit";
import { PROPERTIES } from "@/lib/data/properties";
import { sum } from "@/lib/data/bills";
import { upcomingRepayments } from "@/lib/data/repayments";
import { OPEN_STATEMENT_ID } from "@/lib/seed/card";
import { autopayDate } from "@/lib/logic/statement-dates";
import { useBills, useVendors } from "./billpay-store";
import { useCardTxns, useStatements } from "./card-store";
import { useBatches } from "./expenses-store";
import { useAutopay, useManualPayments, useStatementFlexPay, useVirtualAccounts } from "./payments-store";
import { FLEXPAY_RATES } from "@/lib/config/credit";
import { virtualAccountId } from "@/lib/logic/routing";

export function useLoans(): FlexPayLoan[] {
  const bills = useBills();
  const manual = useManualPayments();
  const statementFlex = useStatementFlexPay();
  return useMemo(() => {
    const repaid = new Map<string, string>();
    for (const p of manual) if (p.kind === "flexpay") for (const id of p.loanIds) repaid.set(id, p.date);
    const fromStatements: FlexPayLoan[] = statementFlex.flatMap((sf) =>
      sf.shares.map((sh) => ({
        id: `FP-${sf.id}-${sh.owner}`,
        billId: sf.statementId,
        invoiceNumber: `Card statement · ${sf.periodLabel}`,
        vendorId: "",
        propertyLabel: sh.owner === "GROUP" ? "Group" : PROPERTIES.find((p) => p.code === sh.owner)?.name ?? sh.owner,
        amount: sh.amount,
        term: sf.term,
        rate: FLEXPAY_RATES[sf.term],
        fee: sh.fee,
        approvedAt: sf.createdAt,
        vendorPaidDate: sf.payDate,
        repayDate: sf.repayDate,
        totalRepay: sh.totalRepay,
        status: sf.payDate > TODAY ? ("scheduled" as const) : ("active" as const),
        repaidDate: null,
        repaymentAccountId: virtualAccountId("operating", sh.owner),
      }))
    );
    return [...loansFromBills(bills), ...fromStatements].map((l) => (repaid.has(l.id) ? { ...l, status: "repaid" as const, repaidDate: repaid.get(l.id)! } : l));
  }, [bills, manual, statementFlex]);
}

export function useFlexPaySummary() {
  const loans = useLoans();
  const bills = useBills();
  return useMemo(() => ({ loans, outstanding: flexPayOutstanding(loans), available: flexPayAvailable(loans), byProperty: flexPayByProperty(loans, bills) }), [loans, bills]);
}

/** Dated debits and certain inflows on every virtual account, from live bills. */
export function useScheduledFlows() {
  const bills = useBills();
  const loans = useLoans();
  return useMemo(() => scheduledFlows(bills, loans, 120), [bills, loans]);
}

/**
 * The paying account for a bill and whether it can pay: the bill amount on
 * the pay date for ACH, the repayment on the repay date for FlexPay.
 */
export function usePayCheck(bill: Bill) {
  const accounts = useVirtualAccounts();
  const flows = useScheduledFlows();
  return useMemo(() => {
    const account = payingAccountFor(bill, accounts);
    if (!account) return null;
    const amount = bill.payment.flexpay ? bill.payment.flexpay.totalRepay : bill.total;
    const date = bill.payment.flexpay ? bill.payment.flexpay.repayDate : bill.payment.payDate;
    return { account, amount, date, check: canPayFrom(bill, account, amount, date, flows, TODAY) };
  }, [bill, accounts, flows]);
}

export type CardBalance = {
  balance: number;
  pending: number;
  available: number;
  limit: number;
  closesOn: string;
  dueDate: string;
  /** Autopay pays 3 days before the due date. */
  autopayDate: string;
  /** The day the money leaves: the autopay date with autopay on, otherwise the due date. */
  paysOn: string;
  openTxns: CardTransaction[];
  shareByProperty: Partial<Record<PropertyOwner, number>>;
  /** This cycle's card spend per property (and Group) against its sub-limit. */
  byProperty: { owner: PropertyCode | "GROUP"; name: string; used: number; limit: number }[];
};

/** Current card balance: the open statement period's charges less payments made this session. */
export function useCardBalance(): CardBalance {
  const txns = useCardTxns();
  const statements = useStatements();
  const manual = useManualPayments();
  const autopay = useAutopay();
  return useMemo(() => {
    const open = statements.find((s) => s.id === OPEN_STATEMENT_ID)!;
    const auto = autopayDate(open.periodStart.slice(0, 7));
    const openTxns = txns.filter((t) => t.date >= open.periodStart && t.date <= open.periodEnd && t.status !== "declined");
    const charges = sum(openTxns.map((t) => t.amount));
    const pending = sum(openTxns.filter((t) => t.status === "pending").map((t) => t.amount));
    const paid = sum(manual.filter((p) => p.kind === "card").map((p) => p.amount));
    const balance = Math.max(0, charges - paid);
    const share: Partial<Record<PropertyOwner, number>> = {};
    for (const t of openTxns) share[t.propertyCode] = (share[t.propertyCode] ?? 0) + t.amount / Math.max(1, charges);
    const used = new Map<PropertyCode | "GROUP", number>();
    for (const t of openTxns) used.set(t.propertyCode, (used.get(t.propertyCode) ?? 0) + t.amount);
    const byProperty = [
      ...PROPERTIES.map((p) => ({ owner: p.code, name: p.name, used: Math.round((used.get(p.code) ?? 0) * 100) / 100, limit: CARD_SUB_LIMITS[p.code] })),
      { owner: "GROUP" as const, name: "Group", used: Math.round((used.get("GROUP") ?? 0) * 100) / 100, limit: CARD_SUB_LIMITS.GROUP },
    ];
    return { balance, pending, available: CARD_LIMIT - balance, limit: CARD_LIMIT, closesOn: open.periodEnd, dueDate: open.dueDate, autopayDate: auto, paysOn: autopay.cardStatements ? auto : open.dueDate, openTxns, shareByProperty: share, byProperty };
  }, [txns, statements, manual, autopay.cardStatements]);
}

export function useLedger(): LedgerEntry[] {
  const bills = useBills();
  const vendors = useVendors();
  const loans = useLoans();
  const statements = useStatements();
  const batches = useBatches();
  const card = useCardBalance();
  const autopay = useAutopay();
  const manual = useManualPayments();
  return useMemo(() => {
    const base = buildLedger(bills, vendors, loans, statements, batches, { amount: card.balance, dueDate: card.paysOn, autopay: autopay.cardStatements });
    const extra: LedgerEntry[] = manual.map((p) => ({
      id: `L-${p.id}`,
      type: p.kind === "card" ? "card-statement-payment" : "flexpay-repayment",
      date: p.date,
      amount: p.amount,
      direction: "out",
      status: "scheduled",
      accountId: p.accountId,
      counterparty: p.via === "flexpay" ? "ΛTMOS · paid with FlexPay" : "ΛTMOS",
      reference: p.kind === "card" ? `Card balance · Oct 2026${p.via === "flexpay" ? " · FlexPay" : ""}` : p.loanIds.join(", "),
      propertyLabel: "All properties",
      traceNumber: null,
    }));
    // A manual FlexPay payment replaces the loan's own scheduled repayment row.
    const paidLoans = new Set(manual.flatMap((p) => p.loanIds));
    return [...extra, ...base.filter((e) => !(e.loanId && paidLoans.has(e.loanId) && e.status === "scheduled"))].sort((a, b) => b.date.localeCompare(a.date));
  }, [bills, vendors, loans, statements, batches, card.balance, card.paysOn, autopay.cardStatements, manual]);
}

export function useRepayments() {
  const { loans } = useFlexPaySummary();
  const bills = useBills();
  const vendors = useVendors();
  const card = useCardBalance();
  const autopay = useAutopay();
  return useMemo(() => upcomingRepayments(loans, bills, vendors, { balance: card.balance, dueDate: card.dueDate, periodLabel: "Oct 2026", shareByProperty: card.shareByProperty }, autopay), [loans, bills, vendors, card.balance, card.dueDate, card.shareByProperty, autopay]);
}

import type { AchReturnCode, Bill, CardStatement, FlexPayLoan, LedgerEntry, ReimbursementBatch, Vendor } from "@/lib/types";
import { TODAY } from "@/lib/seed/now";
import { resolvePayingAccountId, virtualAccountId } from "@/lib/logic/routing";
import { SPLIT_OPERATING } from "./banking";
import { billPropertyLabel } from "./bills";
import { formatMonth } from "@/lib/format";

export const RETURN_CODES: Record<AchReturnCode, string> = {
  R01: "Insufficient funds",
  R02: "Account closed",
  R03: "No account / unable to locate",
  R04: "Invalid account number",
};

export const LEDGER_STATUS_LABEL: Record<LedgerEntry["status"], string> = {
  scheduled: "Scheduled",
  processing: "Processing",
  sent: "Sent",
  settled: "Settled",
  failed: "Failed",
  returned: "Returned",
};

export const LEDGER_TYPE_LABEL: Record<LedgerEntry["type"], string> = {
  "ach-bill-payment": "ACH invoice payment",
  "flexpay-disbursement": "FlexPay vendor payment",
  "flexpay-repayment": "FlexPay repayment",
  "card-statement-payment": "Card statement payment",
  reimbursement: "Reimbursement",
};

function traceFrom(id: string): string {
  let h = 7;
  for (const c of id) h = (h * 33 + c.charCodeAt(0)) % 100_000_000;
  return `0260000${String(h).padStart(8, "0")}`;
}

/**
 * Every ACH bill payment, FlexPay vendor disbursement, FlexPay repayment,
 * card statement payment and reimbursement, derived from live data.
 */
export function buildLedger(bills: Bill[], vendors: Vendor[], loans: FlexPayLoan[], statements: CardStatement[], batches: ReimbursementBatch[], statementDraft: { amount: number; dueDate: string; autopay: boolean } | null): LedgerEntry[] {
  const out: LedgerEntry[] = [];
  const vendorName = (id: string | null) => vendors.find((v) => v.id === id)?.name ?? "Unknown vendor";

  for (const b of bills) {
    if (!["scheduled", "processing", "paid", "failed"].includes(b.status)) continue;
    const flex = !!b.payment.flexpay;
    const status: LedgerEntry["status"] = b.status === "paid" ? "settled" : b.status === "failed" ? "failed" : b.status === "scheduled" ? "scheduled" : (b.paymentStatus ?? "processing");
    out.push({
      id: `L-${b.id}`,
      type: flex ? "flexpay-disbursement" : "ach-bill-payment",
      date: b.payment.payDate,
      amount: b.total,
      direction: "out",
      status,
      accountId: flex ? "atmos" : resolvePayingAccountId(b),
      counterparty: vendorName(b.vendorId),
      reference: `${b.invoiceNumber} · ${b.id}`,
      billId: b.id,
      propertyLabel: billPropertyLabel(b),
      traceNumber: b.payment.traceNumber ?? (status === "scheduled" ? null : traceFrom(b.id)),
      returnCode: b.returnCode,
      fee: b.payment.flexpay?.fee,
      vendorArrivalDate: b.payment.vendorArrivalDate,
      method: b.payment.method,
    });
  }

  for (const l of loans) {
    if (l.status === "scheduled" || l.status === "active") {
      out.push(repayment(l, "scheduled", null));
    } else if (l.status === "repaid") {
      out.push(repayment(l, "settled", traceFrom(l.id)));
    } else if (l.status === "overdue") {
      out.push({ ...repayment(l, "returned", traceFrom(l.id)), returnCode: "R01" });
    }
  }

  function repayment(l: FlexPayLoan, status: LedgerEntry["status"], trace: string | null): LedgerEntry {
    return {
      id: `L-${l.id}`,
      type: "flexpay-repayment",
      date: l.repayDate,
      amount: l.totalRepay,
      direction: "out",
      status,
      accountId: l.repaymentAccountId,
      counterparty: "ΛTMOS",
      reference: l.billId.startsWith("S-") ? `${l.id} · ${l.invoiceNumber}` : `${l.id} · ${vendorName(l.vendorId)} · ${l.billId}`,
      loanId: l.id,
      billId: l.billId,
      propertyLabel: l.propertyLabel,
      traceNumber: trace,
      fee: l.fee,
    };
  }

  for (const s of statements) {
    if (s.status === "paid" && s.paidDate) {
      out.push({ id: `L-${s.id}`, type: "card-statement-payment", date: s.paidDate, amount: s.balance, direction: "out", status: "settled", accountId: SPLIT_OPERATING, counterparty: "ΛTMOS", reference: `Card statement · ${formatMonth(s.periodStart)}`, statementId: s.id, propertyLabel: "All properties", traceNumber: traceFrom(s.id) });
    }
  }
  if (statementDraft && statementDraft.amount > 0) {
    out.push({ id: "L-S-2026-10", type: "card-statement-payment", date: statementDraft.dueDate, amount: statementDraft.amount, direction: "out", status: "scheduled", accountId: SPLIT_OPERATING, counterparty: "ΛTMOS", reference: "Card statement · Oct 2026", statementId: "S-2026-10", propertyLabel: "All properties", traceNumber: null });
  }

  for (const b of batches) {
    out.push({ id: `L-${b.id}`, type: "reimbursement", date: b.achDate, amount: b.total, direction: "out", status: b.status === "paid" ? "settled" : "scheduled", accountId: virtualAccountId("operating", "GROUP"), counterparty: `${b.expenseIds.length} employees`, reference: b.id, batchId: b.id, propertyLabel: "All properties", traceNumber: b.status === "paid" ? traceFrom(b.id) : null });
  }

  return out.sort((a, b) => b.date.localeCompare(a.date));
}

export function isUpcoming(e: LedgerEntry): boolean {
  return e.status === "scheduled" && e.date >= TODAY;
}

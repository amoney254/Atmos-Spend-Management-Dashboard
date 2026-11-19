import type { Bill, FlexPayLoan, FlexPayLoanStatus } from "@/lib/types";
import { TODAY } from "./now";
import { resolvePayingAccountId } from "@/lib/logic/routing";

/**
 * One FlexPay loan per bill paid or scheduled with FlexPay. Status follows
 * the dates: scheduled until Atmos pays the vendor, active until the repay
 * date, repaid after it — except bills listed as overdue.
 */
export function loanForBill(bill: Bill, propertyLabel: string, overdueBillIds: string[]): FlexPayLoan | null {
  const fp = bill.payment.flexpay;
  if (!fp) return null;
  if (!["scheduled", "processing", "paid"].includes(bill.status)) return null;
  let status: FlexPayLoanStatus;
  if (bill.status === "scheduled") status = "scheduled";
  else if (overdueBillIds.includes(bill.id)) status = "overdue";
  else if (fp.repayDate < TODAY) status = "repaid";
  else status = "active";
  const approvedAt = bill.approvals.filter((s) => s.at).map((s) => s.at!).sort().pop() ?? bill.receivedAt;
  return {
    id: `FP-${bill.id.slice(2)}`,
    billId: bill.id,
    invoiceNumber: bill.invoiceNumber,
    vendorId: bill.vendorId ?? "",
    propertyLabel,
    amount: bill.total,
    term: fp.term,
    rate: fp.rate,
    fee: fp.fee,
    approvedAt,
    vendorPaidDate: bill.payment.payDate,
    repayDate: fp.repayDate,
    totalRepay: fp.totalRepay,
    status,
    repaidDate: status === "repaid" ? fp.repayDate : null,
    repaymentAccountId: resolvePayingAccountId(bill),
  };
}

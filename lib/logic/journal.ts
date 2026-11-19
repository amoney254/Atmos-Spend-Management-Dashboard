import type { AllocationSplit, JournalSource } from "@/lib/types";

export type JournalEntryLine = { debit: string; credit: string; amount: number; propertyCode: string | null; source: JournalSource };

export const GL = {
  operatingCash: "1010",
  accountsPayable: "2010",
  flexPayPayable: "2050",
  cardPayable: "2060",
  financingFees: "7130",
  cardRewards: "7140",
} as const;

/** Bill approved: Dr expense GL (per allocation split) / Cr 2010 Accounts payable. */
export function billApprovedLines(glAccount: string, total: number, propertyCode: string | null, splits?: AllocationSplit[]): JournalEntryLine[] {
  if (splits && splits.length > 0) {
    return splits.map((s) => ({ debit: glAccount, credit: GL.accountsPayable, amount: s.amount, propertyCode: s.propertyCode, source: "bill-approved" }));
  }
  return [{ debit: glAccount, credit: GL.accountsPayable, amount: total, propertyCode, source: "bill-approved" }];
}

/** ACH bill payment settled: Dr 2010 / Cr 1010 Operating cash. */
export function achPaymentLines(amount: number, propertyCode: string | null): JournalEntryLine[] {
  return [{ debit: GL.accountsPayable, credit: GL.operatingCash, amount, propertyCode, source: "ach-payment" }];
}

/** FlexPay vendor disbursement: Dr 2010 / Cr 2050; fee: Dr 7130 / Cr 2050. */
export function flexPayDisbursementLines(amount: number, fee: number, propertyCode: string | null): JournalEntryLine[] {
  return [
    { debit: GL.accountsPayable, credit: GL.flexPayPayable, amount, propertyCode, source: "flexpay-disbursement" },
    { debit: GL.financingFees, credit: GL.flexPayPayable, amount: fee, propertyCode, source: "flexpay-fee" },
  ];
}

/** FlexPay repayment: Dr 2050 / Cr 1010. */
export function flexPayRepaymentLines(totalRepay: number, propertyCode: string | null): JournalEntryLine[] {
  return [{ debit: GL.flexPayPayable, credit: GL.operatingCash, amount: totalRepay, propertyCode, source: "flexpay-repayment" }];
}

/** Card transaction cleared: Dr expense GL / Cr 2060 Atmos Card payable. */
export function cardTransactionLines(glAccount: string, amount: number, propertyCode: string | null): JournalEntryLine[] {
  return [{ debit: glAccount, credit: GL.cardPayable, amount, propertyCode, source: "card-transaction" }];
}

/** Statement paid: Dr 2060 / Cr 1010. */
export function cardStatementPaymentLines(amount: number): JournalEntryLine[] {
  return [{ debit: GL.cardPayable, credit: GL.operatingCash, amount, propertyCode: null, source: "card-statement-payment" }];
}

/** Cash back: Dr 2060 / Cr 7140 Card rewards income. */
export function cashBackLines(amount: number): JournalEntryLine[] {
  return [{ debit: GL.cardPayable, credit: GL.cardRewards, amount, propertyCode: null, source: "cash-back" }];
}

import type { BankAccountPurpose, Bill, FlexPayLoan, PropertyCode, VirtualAccount } from "@/lib/types";
import { addDays, type ISODate } from "@/lib/dates";
import { TODAY } from "@/lib/seed/now";
import { CARD_STATEMENTS, OPEN_STATEMENT_ID } from "@/lib/seed/card";
import { GROUP_FUNDING_MONTHLY, PAYROLL_PER_RUN, groupFundingShare, payrollFundingDate, payrollRuns, reserveFundingAmount, reserveFundingDate, statementShares } from "@/lib/seed/banking";
import { nextBusinessDay } from "@/lib/logic/business-days";
import { autopayDate } from "@/lib/logic/statement-dates";
import { resolvePayingAccountId, virtualAccountId, type ScheduledFlow } from "@/lib/logic/routing";
import { PROPERTIES } from "./properties";

export { BANK_ACCOUNT_PURPOSE_TEXT, BANK_NAME } from "@/lib/seed/banking";

export const PURPOSE_LABEL: Record<BankAccountPurpose, string> = { operating: "Operating", payroll: "Payroll", reserve: "Reserve" };

/** Sentinel account id for card statements split across each property's Operating account. */
export const SPLIT_OPERATING = "VA-OP-*";

function ownerName(owner: PropertyCode | "GROUP"): string {
  return owner === "GROUP" ? "Group" : PROPERTIES.find((p) => p.code === owner)?.name ?? owner;
}

/** "Operating · Hotelify Midtown ••2210" */
export function virtualAccountLabel(va: VirtualAccount): string {
  return `${PURPOSE_LABEL[va.purpose]} · ${ownerName(va.propertyCode)} ••${va.accountLast4}`;
}

/** "Reserve · NYC-MID" */
export function virtualAccountShortLabel(va: Pick<VirtualAccount, "purpose" | "propertyCode">): string {
  return `${PURPOSE_LABEL[va.purpose]} · ${va.propertyCode === "GROUP" ? "Group" : va.propertyCode}`;
}

export function accountLabel(id: string, accounts: VirtualAccount[], short = false): string {
  if (id === SPLIT_OPERATING) return "Operating · by property";
  if (id === "atmos") return "Paid by ΛTMOS";
  const va = accounts.find((a) => a.id === id);
  return va ? (short ? virtualAccountShortLabel(va) : virtualAccountLabel(va)) : "—";
}

export function payingAccountFor(bill: Pick<Bill, "glAccount" | "allocation" | "propertyCode">, accounts: VirtualAccount[]): VirtualAccount | undefined {
  const id = resolvePayingAccountId(bill);
  return accounts.find((a) => a.id === id);
}

export function propertyAccounts(code: PropertyCode | "GROUP", accounts: VirtualAccount[]): VirtualAccount[] {
  return accounts.filter((a) => a.propertyCode === code);
}

/**
 * Everything dated after today that will move money on a virtual account:
 * bill payments and FlexPay repayments (from the routed account), payroll
 * funding and payroll runs, reserve and Group funding, and card statement autopay
 * split by property. Transfers are certain; nothing here is a card settlement.
 */
export function scheduledFlows(bills: Bill[], loans: FlexPayLoan[], horizonDays = 56, today: ISODate = TODAY): ScheduledFlow[] {
  const out: ScheduledFlow[] = [];
  const end = addDays(today, horizonDays);
  const byBill = new Map(loans.map((l) => [l.billId, l]));
  for (const b of bills) {
    const va = resolvePayingAccountId(b);
    if (b.payment.flexpay) {
      const loan = byBill.get(b.id);
      const open = b.status === "needs-approval" || loan?.status === "scheduled" || loan?.status === "active";
      const date = loan?.repayDate ?? b.payment.flexpay.repayDate;
      if (open && date >= today && date <= end) out.push({ virtualAccountId: va, date, amount: loan?.totalRepay ?? b.payment.flexpay.totalRepay, direction: "out", certain: true, kind: "flexpay-repayment", billId: b.id, description: `FlexPay repayment · ${b.invoiceNumber}` });
    } else if ((b.status === "scheduled" || b.status === "needs-approval") && b.payment.payDate >= today && b.payment.payDate <= end) {
      out.push({ virtualAccountId: va, date: b.payment.payDate, amount: b.total, direction: "out", certain: true, kind: "bill", billId: b.id, description: `ACH · ${b.invoiceNumber}` });
    }
  }
  // Card statements paid with FlexPay: each property repays its share.
  for (const l of loans) {
    if (!l.billId.startsWith("S-") || (l.status !== "scheduled" && l.status !== "active")) continue;
    if (l.repayDate >= today && l.repayDate <= end) out.push({ virtualAccountId: l.repaymentAccountId, date: l.repayDate, amount: l.totalRepay, direction: "out", certain: true, kind: "flexpay-repayment", description: `FlexPay repayment · ${l.invoiceNumber}` });
  }
  for (const run of payrollRuns(addDays(today, 1), addDays(end, 4))) {
    const fund = payrollFundingDate(run);
    for (const p of PROPERTIES) {
      if (fund > today && fund <= end) {
        out.push({ virtualAccountId: virtualAccountId("operating", p.code), date: fund, amount: PAYROLL_PER_RUN[p.code], direction: "out", certain: true, kind: "transfer", description: `Payroll funding · payroll run ${run}` });
        out.push({ virtualAccountId: virtualAccountId("payroll", p.code), date: fund, amount: PAYROLL_PER_RUN[p.code], direction: "in", certain: true, kind: "transfer", description: `Payroll funding · payroll run ${run}` });
      }
      if (run > today && run <= end) out.push({ virtualAccountId: virtualAccountId("payroll", p.code), date: run, amount: PAYROLL_PER_RUN[p.code], direction: "out", certain: true, kind: "payroll-run", description: "Payroll run" });
    }
  }
  for (let m = 1; m <= Math.ceil(horizonDays / 28) + 1; m++) {
    const [y, mm] = today.slice(0, 7).split("-").map(Number);
    const month = new Date(Date.UTC(y, mm - 1 + m, 1)).toISOString().slice(0, 7);
    const rDate = reserveFundingDate(month);
    const gDate = nextBusinessDay(`${month}-01`);
    for (const p of PROPERTIES) {
      if (rDate > today && rDate <= end) {
        const amount = reserveFundingAmount(p.code, month);
        out.push({ virtualAccountId: virtualAccountId("operating", p.code), date: rDate, amount, direction: "out", certain: true, kind: "transfer", description: "Reserve funding" });
        out.push({ virtualAccountId: virtualAccountId("reserve", p.code), date: rDate, amount, direction: "in", certain: true, kind: "transfer", description: "Reserve funding" });
      }
      if (gDate > today && gDate <= end && GROUP_FUNDING_MONTHLY > 0) {
        out.push({ virtualAccountId: virtualAccountId("operating", p.code), date: gDate, amount: groupFundingShare(p.code), direction: "out", certain: true, kind: "transfer", description: "Group shared-cost funding" });
        out.push({ virtualAccountId: virtualAccountId("operating", "GROUP"), date: gDate, amount: groupFundingShare(p.code), direction: "in", certain: true, kind: "transfer", description: `Group funding from ${p.code}` });
      }
    }
  }
  const open = CARD_STATEMENTS.find((s) => s.id === OPEN_STATEMENT_ID);
  // Autopay pays 3 days before the due date (lib/logic/statement-dates.ts).
  const autoOn = open ? autopayDate(open.periodStart.slice(0, 7)) : "";
  if (open && autoOn > today && autoOn <= end) {
    for (const share of statementShares(open.id)) out.push({ virtualAccountId: virtualAccountId("operating", share.owner), date: autoOn, amount: share.amount, direction: "out", certain: true, kind: "card-autopay", description: "ΛTMOS card statement autopay" });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

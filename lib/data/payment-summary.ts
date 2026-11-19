import type { Bill } from "@/lib/types";
import type { ISODate } from "@/lib/dates";
import { sum } from "./bills";

export type CashOutLine = { date: ISODate; amount: number; kind: "ach" | "flexpay-repayment" };

/** When approving these bills takes cash out: ACH on the pay date, FlexPay on the repay date. */
export function cashOutByDate(bills: Bill[]): CashOutLine[] {
  const map = new Map<string, CashOutLine>();
  for (const b of bills) {
    const fp = b.payment.flexpay;
    const line: CashOutLine = fp ? { date: fp.repayDate, amount: fp.totalRepay, kind: "flexpay-repayment" } : { date: b.payment.payDate, amount: b.total, kind: "ach" };
    const key = `${line.date}-${line.kind}`;
    const prev = map.get(key);
    map.set(key, prev ? { ...prev, amount: sum([prev.amount, line.amount]) } : line);
  }
  return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export function totalFlexPayFees(bills: Bill[]): number {
  return sum(bills.map((b) => b.payment.flexpay?.fee ?? 0));
}

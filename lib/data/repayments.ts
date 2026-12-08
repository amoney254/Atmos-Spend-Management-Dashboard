import type { Bill, FlexPayLoan, PropertyCode, Vendor } from "@/lib/types";
import { virtualAccountId } from "@/lib/logic/routing";
import { fromCents, toCents } from "@/lib/logic/money";
import { PROPERTIES } from "./properties";
import type { ISODate } from "@/lib/dates";
import { TODAY } from "@/lib/seed/now";
import { flexPayLabel } from "./flexpay";

export type Repayment = {
  id: string;
  kind: "card" | "flexpay";
  reference: string;
  sublabel: string;
  dueDate: ISODate;
  amount: number;
  fee: number;
  accountId: string;
  autopay: boolean;
  status: "scheduled" | "overdue";
  loanId?: string;
  billId?: string;
  /** Card statement lines: the property whose share this is. */
  propertyCode?: PropertyCode | "GROUP";
};

/** Splits a statement balance by each property's share of its charges, to the cent. */
export function splitStatement(balance: number, shareByProperty: Partial<Record<PropertyCode | "GROUP", number>>): { owner: PropertyCode | "GROUP"; amount: number }[] {
  const owners = (Object.keys(shareByProperty) as (PropertyCode | "GROUP")[]).filter((o) => (shareByProperty[o] ?? 0) > 0).sort();
  const total = owners.reduce((s, o) => s + (shareByProperty[o] ?? 0), 0) || 1;
  let left = toCents(balance);
  return owners.map((owner, i) => {
    const cents = i === owners.length - 1 ? left : Math.round((toCents(balance) * (shareByProperty[owner] ?? 0)) / total);
    left -= cents;
    return { owner, amount: fromCents(cents) };
  });
}

/** What the hotel owes Atmos next: the open card statement (one line per property) and every unpaid FlexPay. */
export function upcomingRepayments(loans: FlexPayLoan[], bills: Bill[], vendors: Vendor[], card: { balance: number; dueDate: ISODate; periodLabel: string; shareByProperty: Partial<Record<PropertyCode | "GROUP", number>> }, autopay: { cardStatements: boolean; flexpay: boolean }): Repayment[] {
  const out: Repayment[] = [];
  if (card.balance > 0)
    for (const share of splitStatement(card.balance, card.shareByProperty)) {
      const name = share.owner === "GROUP" ? "Group · shared virtual cards" : PROPERTIES.find((p) => p.code === share.owner)?.name ?? share.owner;
      out.push({ id: `rep-card-${share.owner}`, kind: "card", reference: `Card statement · ${card.periodLabel}`, sublabel: name, dueDate: card.dueDate, amount: share.amount, fee: 0, accountId: virtualAccountId("operating", share.owner), autopay: autopay.cardStatements, status: card.dueDate < TODAY ? "overdue" : "scheduled", propertyCode: share.owner });
    }
  for (const l of loans) {
    if (l.status === "repaid") continue;
    if (l.billId.startsWith("S-")) {
      out.push({ id: `rep-${l.id}`, kind: "flexpay", reference: l.invoiceNumber, sublabel: `${l.propertyLabel} · FlexPay ${l.term} repayment`, dueDate: l.repayDate, amount: l.totalRepay, fee: l.fee, accountId: l.repaymentAccountId, autopay: autopay.flexpay, status: "scheduled", loanId: l.id });
      continue;
    }
    const vendor = vendors.find((v) => v.id === l.vendorId)?.name ?? "Vendor";
    out.push({
      id: `rep-${l.id}`,
      kind: "flexpay",
      reference: flexPayLabel(l, vendor),
      sublabel: `${l.billId} · FlexPay ${l.term} repayment`,
      dueDate: l.repayDate,
      amount: l.totalRepay,
      fee: l.fee,
      accountId: l.repaymentAccountId,
      autopay: l.status === "overdue" ? false : autopay.flexpay,
      status: l.status === "overdue" ? "overdue" : "scheduled",
      loanId: l.id,
      billId: l.billId,
    });
  }
  return out.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

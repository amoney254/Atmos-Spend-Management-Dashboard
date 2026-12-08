import type { BankAccountPurpose, Bill, PropertyCode, VirtualAccount } from "@/lib/types";
import type { ISODate } from "@/lib/dates";
import { ACH_DESCRIPTION_PREFIX } from "@/lib/config/banking";
import { fromCents, toCents } from "./money";

// Which virtual account pays a bill, and whether it can. Every bill payment
// and FlexPay repayment goes through here.

/** GL accounts that are capital expenditures and pay from the Reserve account. */
export const CAPEX_GL = ["1610", "1620"];

const PREFIX: Record<BankAccountPurpose, string> = { operating: "OP", payroll: "PR", reserve: "RS" };

export function virtualAccountId(purpose: BankAccountPurpose, owner: PropertyCode | "GROUP"): string {
  return `VA-${PREFIX[purpose]}-${owner}`;
}

export function isCapex(bill: Pick<Bill, "glAccount">): boolean {
  return CAPEX_GL.includes(bill.glAccount);
}

export type RoutingRule = { id: "capex" | "allocated" | "default" | "flexpay" | "payroll"; text: string };

/** The routing rules in plain words, for BillPay Settings and the Bank Accounts drawer. */
export const ROUTING_RULES: RoutingRule[] = [
  { id: "default", text: "Invoices pay from the property's Operating virtual account." },
  { id: "capex", text: "Capex invoices (GL 1610 FF&E, 1620 Building improvements) pay from the property's Reserve virtual account." },
  { id: "allocated", text: "Invoices allocated across properties pay from Operating · Group. Each property's share still posts to its own P&L through the allocation journal entries." },
  { id: "flexpay", text: "FlexPay: ΛTMOS pays the vendor. The repayment is debited from the account that would have paid the invoice." },
  { id: "payroll", text: "Payroll virtual accounts never pay invoices. They are funded before each payroll run and debited for payroll only." },
];

/** The rule that sends a bill to its paying account. */
export function routingRuleFor(bill: Pick<Bill, "glAccount" | "allocation" | "propertyCode">): RoutingRule {
  if (bill.allocation && bill.allocation.splits.length > 1) return ROUTING_RULES.find((r) => r.id === "allocated")!;
  if (isCapex(bill)) return ROUTING_RULES.find((r) => r.id === "capex")!;
  return ROUTING_RULES.find((r) => r.id === "default")!;
}

/** The virtual account a bill is paid from (and its FlexPay repayment debited from). */
export function resolvePayingAccountId(bill: Pick<Bill, "glAccount" | "allocation" | "propertyCode">): string {
  if (bill.allocation && bill.allocation.splits.length > 1) return virtualAccountId("operating", "GROUP");
  const owner = bill.propertyCode ?? "GROUP";
  return virtualAccountId(isCapex(bill) ? "reserve" : "operating", owner);
}

/** "Reserve · NYC-MID", "Operating · Group" */
export function routedAccountShortLabel(bill: Pick<Bill, "glAccount" | "allocation" | "propertyCode">): string {
  const id = resolvePayingAccountId(bill);
  const purpose = id.startsWith("VA-RS") ? "Reserve" : "Operating";
  const owner = id.slice(6);
  return `${purpose} · ${owner === "GROUP" ? "Group" : owner}`;
}

export function resolvePayingAccount(bill: Pick<Bill, "glAccount" | "allocation" | "propertyCode">, accounts: VirtualAccount[]): VirtualAccount | undefined {
  const id = resolvePayingAccountId(bill);
  return accounts.find((a) => a.id === id);
}

/** Accounts the routing rules allow for a bill. Today that is exactly one. */
export function allowedPayingAccounts(bill: Pick<Bill, "glAccount" | "allocation" | "propertyCode">, accounts: VirtualAccount[]): VirtualAccount[] {
  return accounts.filter((a) => a.id === resolvePayingAccountId(bill) && a.purpose !== "payroll");
}

/** A dated movement on a virtual account that hasn't happened yet. */
export type ScheduledFlowKind = "bill" | "flexpay-repayment" | "card-autopay" | "transfer" | "payroll-run";
export type ScheduledFlow = { virtualAccountId: string; date: ISODate; amount: number; direction: "in" | "out"; /** Transfers are certain; card settlements are not. */ certain: boolean; kind: ScheduledFlowKind; billId?: string; description: string };

export type PayCheck = { ok: boolean; problems: string[]; projectedAvailable: number };

function usd(v: number): string {
  return `$${new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v)}`;
}

/**
 * Whether `amount` for `bill` can go out of `account` on `date`: allowed by
 * the routing rules, within the bank's per-payment and daily limits, and
 * within the projected available balance on that date (current available −
 * scheduled debits before it + certain inflows before it). The bill's own
 * scheduled payment is left out of the schedule.
 */
export function canPayFrom(bill: Pick<Bill, "id" | "glAccount" | "allocation" | "propertyCode">, account: VirtualAccount, amount: number, date: ISODate, schedule: ScheduledFlow[], today: ISODate): PayCheck {
  const problems: string[] = [];
  const own = schedule.filter((f) => f.virtualAccountId === account.id && f.billId !== bill.id);
  if (account.purpose === "payroll") problems.push("Payroll virtual accounts can't pay invoices.");
  else if (account.id !== resolvePayingAccountId(bill)) problems.push("The routing rules don't allow this account for this invoice.");
  if (account.status === "frozen") problems.push("This virtual account is frozen by the bank.");
  const { perPayment, dailyOutgoing } = account.limits;
  if (perPayment !== null && amount > perPayment) problems.push(`Over the bank's per-payment limit of ${usd(perPayment)} on this account.`);
  if (dailyOutgoing !== null) {
    const sameDay = fromCents(own.filter((f) => f.direction === "out" && f.date === date).reduce((s, f) => s + toCents(f.amount), 0)) + (date === today ? account.usedToday : 0);
    if (amount + sameDay > dailyOutgoing) problems.push(`Over the bank's daily outgoing limit of ${usd(dailyOutgoing)} with ${usd(sameDay)} already going out ${date === today ? "today" : "that day"}.`);
  }
  const before = own.filter((f) => f.date >= today && f.date < date);
  const debits = before.filter((f) => f.direction === "out").reduce((s, f) => s + toCents(f.amount), 0);
  const inflows = before.filter((f) => f.direction === "in" && f.certain).reduce((s, f) => s + toCents(f.amount), 0);
  const projectedAvailable = fromCents(toCents(account.availableBalance) - debits + inflows);
  if (amount > projectedAvailable) problems.push(`Over the projected available balance of ${usd(projectedAvailable)} on the pay date.`);
  return { ok: problems.length === 0, problems, projectedAvailable };
}

/** ACH company entry description / addenda: "HTLFY NYC-MID INV-88213". */
export function achDescription(bill: Pick<Bill, "propertyCode" | "invoiceNumber" | "allocation">): string {
  const owner = bill.allocation && bill.allocation.splits.length > 1 ? "GROUP" : bill.propertyCode ?? "GROUP";
  return `${ACH_DESCRIPTION_PREFIX} ${owner} ${bill.invoiceNumber}`;
}

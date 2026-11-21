import type { BankAccount, BankAccountPurpose, Brand, PropertyCode, VirtualAccount, VirtualAccountTxn, VirtualAccountTxnKind } from "@/lib/types";
import { addDays, diffDays, type ISODate } from "@/lib/dates";
import { BANK_NAME, PAYROLL_FUNDING_LEAD_DAYS, RESERVE_FUNDING_RATE } from "@/lib/config/banking";
import { REVENUE_BY_MONTH, reserveFundingAmount, reserveFundingDate } from "./revenue";
import { nextBusinessDay, subtractBusinessDays } from "@/lib/logic/business-days";
import { fromCents, toCents } from "@/lib/logic/money";
import { resolvePayingAccountId, virtualAccountId } from "@/lib/logic/routing";
import { mulberry32, range } from "./rng";
import { TODAY } from "./now";
import { PROPERTIES, OCTOBER_PACE_SEED } from "./properties";
import { BILLS, OVERDUE_FLEXPAY_BILL_IDS, VENDORS } from "./bills";
import { loanForBill } from "./flexpay-loans";
import { CARD_STATEMENTS, CARD_TRANSACTIONS } from "./card";
import { REIMBURSEMENT_BATCHES } from "./expenses";

// Hotelify Group banks with First Harbor Bank: three accounts, each holding a
// virtual account per property (Operating also has one for Group). Balances
// are what the bank feed reports today; the last 90 days of activity below
// lead to them exactly.

export { BANK_NAME, REVENUE_BY_MONTH, reserveFundingAmount, reserveFundingDate };

const ACCOUNT_META: Record<BankAccountPurpose, { id: string; name: string; last4: string; routingLast4: string }> = {
  operating: { id: "BA-4821", name: "Operating", last4: "4821", routingLast4: "0213" },
  payroll: { id: "BA-7710", name: "Payroll", last4: "7710", routingLast4: "0213" },
  reserve: { id: "BA-3092", name: "Reserve", last4: "3092", routingLast4: "0213" },
};

export const BANK_ACCOUNT_PURPOSE_TEXT: Record<BankAccountPurpose, string> = {
  operating: "Day-to-day vendor invoices, card statements and FlexPay repayments.",
  payroll: "Funded before each payroll run. Payroll debits only.",
  reserve: "FF&E and capital expenditure reserve.",
};

export const ACTIVITY_START = addDays(TODAY, -89);

const BY_CODE = new Map(PROPERTIES.map((p) => [p.code, p]));
const ROOMS_TOTAL = PROPERTIES.reduce((s, p) => s + p.rooms, 0);

const LIMITS: Record<Brand | "Group", { perPayment: number; dailyOutgoing: number }> = {
  "Hotelify Grand": { perPayment: 250_000, dailyOutgoing: 500_000 },
  "Hotelify Select": { perPayment: 150_000, dailyOutgoing: 300_000 },
  "Hotelify Express": { perPayment: 100_000, dailyOutgoing: 200_000 },
  Group: { perPayment: 250_000, dailyOutgoing: 500_000 },
};
const RESERVE_LIMITS = { perPayment: 500_000, dailyOutgoing: 1_000_000 };

const OWNERS: (PropertyCode | "GROUP")[] = [...PROPERTIES.map((p) => p.code), "GROUP"];

function last4For(id: string): string {
  if (id === "VA-OP-NYC-MID") return "2210";
  let h = 2166136261;
  for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return String((h >>> 0) % 10_000).padStart(4, "0");
}

/** Cash out of an Operating virtual account over the next 4 weeks (Oct 19 – Nov 15): ACH invoices still to go out and open FlexPay repayments. */
export function operatingCashOutNext4Weeks(owner: PropertyCode | "GROUP"): number {
  const end = addDays(TODAY, 27);
  const id = virtualAccountId("operating", owner);
  let cents = 0;
  for (const b of BILLS) {
    if (resolvePayingAccountId(b) !== id) continue;
    if (b.payment.flexpay) {
      const loan = loanForBill(b, "", OVERDUE_FLEXPAY_BILL_IDS);
      const open = b.status === "needs-approval" || loan?.status === "scheduled" || loan?.status === "active";
      const date = loan?.repayDate ?? b.payment.flexpay.repayDate;
      if (open && date >= TODAY && date <= end) cents += toCents(loan?.totalRepay ?? b.payment.flexpay.totalRepay);
    } else if ((b.status === "scheduled" || b.status === "needs-approval") && b.payment.payDate >= TODAY && b.payment.payDate <= end) cents += toCents(b.total);
  }
  return fromCents(cents);
}

/**
 * Balances the bank reports today. Operating covers 1.35–1.9× its next 4
 * weeks of cash out; Payroll holds about one biweekly run; Reserve is what
 * monthly funding at RESERVE_FUNDING_RATE leaves after capex (the activity
 * below is built backward from it).
 */
function targetBalance(purpose: BankAccountPurpose, owner: PropertyCode | "GROUP"): number {
  if (owner === "GROUP") return Math.max(186_450, Math.round((operatingCashOutNext4Weeks("GROUP") * 1.45) / 100) * 100);
  const p = BY_CODE.get(owner)!;
  const r = mulberry32(9_100 + PROPERTIES.indexOf(p) * 13 + (purpose === "operating" ? 0 : purpose === "payroll" ? 1 : 2));
  const size = (p.rooms - 164) / (448 - 164);
  if (purpose === "operating") return owner === "NYC-MID" ? Math.max(1_120_400, Math.round((operatingCashOutNext4Weeks(owner) * 1.6) / 100) * 100) : Math.round((operatingCashOutNext4Weeks(owner) * range(r, 1.35, 1.9)) / 100) * 100;
  if (purpose === "payroll") return Math.round((PAYROLL_PER_RUN[owner] * range(r, 1.0, 1.08)) / 100) * 100;
  if (owner === "NYC-MID") return 380_000;
  if (owner === "MIA-RBY") return 455_000;
  return Math.round((120_000 + size * 480_000 * range(r, 0.85, 1.0)) / 100) * 100;
}

/** Each property's biweekly payroll (about $2,000 a head), moved to its Payroll virtual account two business days before the run. */
export const PAYROLL_PER_RUN: Record<PropertyCode, number> = Object.fromEntries(PROPERTIES.map((p) => [p.code, Math.round((p.headcount * 2_000) / 10) * 10])) as Record<PropertyCode, number>;

/** Payroll runs every other Friday; the anchor run was Oct 9, 2026. */
export function payrollRuns(from: ISODate, to: ISODate): ISODate[] {
  const out: ISODate[] = [];
  let d: ISODate = "2026-10-09";
  while (d > from) d = addDays(d, -14);
  for (; d <= to; d = addDays(d, 14)) if (d >= from) out.push(d);
  return out;
}

export function payrollFundingDate(run: ISODate): ISODate {
  return subtractBusinessDays(run, PAYROLL_FUNDING_LEAD_DAYS);
}

/** Group's shared costs are funded on the first business day of each month, split by rooms. */
export const GROUP_FUNDING_MONTHLY = 96_000;
export function groupFundingShare(code: PropertyCode): number {
  return fromCents(Math.round((toCents(GROUP_FUNDING_MONTHLY) * BY_CODE.get(code)!.rooms) / ROOMS_TOTAL));
}

type Raw = Omit<VirtualAccountTxn, "id" | "balanceAfter">;

function months(from: ISODate, to: ISODate): string[] {
  const out: string[] = [];
  for (let m = from.slice(0, 7); m <= to.slice(0, 7); ) {
    out.push(m);
    const [y, mm] = m.split("-").map(Number);
    m = mm === 12 ? `${y + 1}-01` : `${y}-${String(mm + 1).padStart(2, "0")}`;
  }
  return out;
}

function propertyLabel(owner: PropertyCode | "GROUP"): string {
  return owner === "GROUP" ? "Group" : owner;
}

/** Each property's share of a card statement, from the statement's own transactions. */
export function statementShares(statementId: string): { owner: PropertyCode | "GROUP"; amount: number }[] {
  const s = CARD_STATEMENTS.find((x) => x.id === statementId)!;
  const txns = CARD_TRANSACTIONS.filter((t) => t.status !== "declined" && t.date >= s.periodStart && t.date <= s.periodEnd);
  const byOwner = new Map<PropertyCode | "GROUP", number>();
  for (const t of txns) {
    const owner = t.propertyCode;
    byOwner.set(owner, (byOwner.get(owner) ?? 0) + toCents(t.amount));
  }
  const total = [...byOwner.values()].reduce((a, b) => a + b, 0) || 1;
  const balance = toCents(s.balance);
  const owners = [...byOwner.keys()].sort();
  let left = balance;
  return owners.map((owner, i) => {
    const cents = i === owners.length - 1 ? left : Math.round((balance * byOwner.get(owner)!) / total);
    left -= cents;
    return { owner, amount: fromCents(cents) };
  });
}

function buildActivity(): { accounts: VirtualAccount[]; txns: VirtualAccountTxn[] } {
  const raw: Raw[] = [];
  const push = (purpose: BankAccountPurpose, owner: PropertyCode | "GROUP", t: Omit<Raw, "virtualAccountId">) => raw.push({ ...t, virtualAccountId: virtualAccountId(purpose, owner) });
  const transfer = (id: string, date: ISODate, kind: VirtualAccountTxnKind, amount: number, from: [BankAccountPurpose, PropertyCode | "GROUP"], to: [BankAccountPurpose, PropertyCode | "GROUP"], description: string) => {
    push(from[0], from[1], { date, kind, description, direction: "out", amount, counterparty: `${ACCOUNT_META[to[0]].name} · ${propertyLabel(to[1])}`, transferId: id });
    push(to[0], to[1], { date, kind, description, direction: "in", amount, counterparty: `${ACCOUNT_META[from[0]].name} · ${propertyLabel(from[1])}`, transferId: id });
  };

  // Payroll funding and payroll runs.
  for (const run of payrollRuns(addDays(ACTIVITY_START, PAYROLL_FUNDING_LEAD_DAYS + 2), TODAY)) {
    const fund = payrollFundingDate(run);
    for (const p of PROPERTIES) {
      if (fund >= ACTIVITY_START && fund <= TODAY) transfer(`TR-PR-${p.code}-${run}`, fund, "payroll-funding", PAYROLL_PER_RUN[p.code], ["operating", p.code], ["payroll", p.code], `Payroll funding · payroll run ${run}`);
      if (run <= TODAY) push("payroll", p.code, { date: run, kind: "payroll-run", description: `Payroll · ${p.code}`, direction: "out", amount: PAYROLL_PER_RUN[p.code], counterparty: "Payroll" });
    }
  }

  // Reserve funding on the 5th, and Group funding on the first business day.
  for (const month of months(ACTIVITY_START, TODAY)) {
    const rDate = reserveFundingDate(month);
    const gDate = nextBusinessDay(`${month}-01`);
    for (const p of PROPERTIES) {
      if (rDate >= ACTIVITY_START && rDate <= TODAY) transfer(`TR-RS-${p.code}-${month}`, rDate, "reserve-funding", reserveFundingAmount(p.code, month), ["operating", p.code], ["reserve", p.code], `Reserve funding · ${RESERVE_FUNDING_RATE * 100}% of prior-month revenue`);
      if (gDate >= ACTIVITY_START && gDate <= TODAY) transfer(`TR-GR-${p.code}-${month}`, gDate, "group-funding", groupFundingShare(p.code), ["operating", p.code], ["operating", "GROUP"], "Group shared-cost funding · by rooms");
    }
  }

  // Bill payments and FlexPay repayments from the account routing chose.
  for (const b of BILLS) {
    const va = resolvePayingAccountId(b);
    const owner = va.slice(6) as PropertyCode | "GROUP";
    const purpose: BankAccountPurpose = va.startsWith("VA-RS") ? "reserve" : "operating";
    if (b.payment.flexpay) {
      const loan = loanForBill(b, "", OVERDUE_FLEXPAY_BILL_IDS);
      if (loan?.status === "repaid" && loan.repayDate >= ACTIVITY_START && loan.repayDate <= TODAY)
        push(purpose, owner, { date: loan.repayDate, kind: "flexpay-repayment", description: `FlexPay repayment · ${b.invoiceNumber}`, direction: "out", amount: loan.totalRepay, counterparty: "ΛTMOS", billId: b.id });
    } else if ((b.status === "paid" || b.status === "processing") && b.payment.payDate >= ACTIVITY_START && b.payment.payDate <= TODAY) {
      push(purpose, owner, { date: b.payment.payDate, kind: "bill-payment", description: `ACH ${owner === "GROUP" ? "HTLFY GROUP" : `HTLFY ${owner}`} ${b.invoiceNumber}`, direction: "out", amount: b.total, counterparty: VENDORS.find((v) => v.id === b.vendorId)?.name ?? "Vendor", billId: b.id });
    }
  }

  // Card statement autopay: each property's share from its Operating account.
  for (const s of CARD_STATEMENTS) {
    if (s.status !== "paid" || !s.paidDate || s.paidDate < ACTIVITY_START || s.paidDate > TODAY) continue;
    for (const share of statementShares(s.id)) push("operating", share.owner, { date: s.paidDate, kind: "card-autopay", description: `ΛTMOS card statement · ${s.periodStart.slice(0, 7)}`, direction: "out", amount: share.amount, counterparty: "ΛTMOS" });
  }

  for (const batch of REIMBURSEMENT_BATCHES) {
    if (batch.status !== "paid" || batch.achDate < ACTIVITY_START || batch.achDate > TODAY) continue;
    push("operating", "GROUP", { date: batch.achDate, kind: "reimbursement", description: `Reimbursements · ${batch.id}`, direction: "out", amount: batch.total, counterparty: `${batch.expenseIds.length} employees` });
  }

  // Card settlements from each property's merchant ID close the gap between
  // the opening balance and today's balance; they follow occupancy by month.
  for (const p of PROPERTIES) {
    const id = virtualAccountId("operating", p.code);
    const r = mulberry32(9_700 + PROPERTIES.indexOf(p) * 7);
    const net = raw.filter((t) => t.virtualAccountId === id).reduce((s, t) => s + (t.direction === "in" ? 1 : -1) * toCents(t.amount), 0);
    const target = toCents(targetBalance("operating", p.code));
    const opening = Math.round(target * range(r, 0.88, 1.02));
    const total = target - opening - net;
    const days = diffDays(ACTIVITY_START, TODAY) + 1;
    const weights = Array.from({ length: days }, (_, i) => (p.occupancyByMonth[addDays(ACTIVITY_START, i).slice(0, 7)] ?? OCTOBER_PACE_SEED[p.code]) * range(r, 0.8, 1.2));
    const wTotal = weights.reduce((a, b) => a + b, 0);
    const merchant = last4For(`MID-${p.code}`);
    let left = total;
    weights.forEach((w, i) => {
      const cents = i === days - 1 ? left : Math.round((total * w) / wTotal);
      left -= cents;
      push("operating", p.code, { date: addDays(ACTIVITY_START, i), kind: "card-settlement", description: `Card settlement · merchant ID ••${merchant}`, direction: "in", amount: fromCents(cents), counterparty: `${BANK_NAME} Merchant Services` });
    });
  }

  // Running balances, from an opening balance that makes today's balance match the bank.
  const accounts: VirtualAccount[] = [];
  const txns: VirtualAccountTxn[] = [];
  for (const purpose of ["operating", "payroll", "reserve"] as BankAccountPurpose[]) {
    for (const owner of OWNERS) {
      if (owner === "GROUP" && purpose !== "operating") continue;
      const id = virtualAccountId(purpose, owner);
      const mine = raw.filter((t) => t.virtualAccountId === id).sort((a, b) => a.date.localeCompare(b.date) || (a.direction === b.direction ? 0 : a.direction === "in" ? -1 : 1));
      const target = toCents(targetBalance(purpose, owner));
      const net = mine.reduce((s, t) => s + (t.direction === "in" ? 1 : -1) * toCents(t.amount), 0);
      let bal = target - net;
      mine.forEach((t, i) => {
        bal += (t.direction === "in" ? 1 : -1) * toCents(t.amount);
        txns.push({ ...t, id: `${id}-${String(i).padStart(4, "0")}`, balanceAfter: fromCents(bal) });
      });
      const brand = owner === "GROUP" ? "Group" : BY_CODE.get(owner)!.brand;
      const usedToday = fromCents(mine.filter((t) => t.direction === "out" && t.date === TODAY).reduce((s, t) => s + toCents(t.amount), 0));
      accounts.push({
        id,
        bankAccountId: ACCOUNT_META[purpose].id,
        purpose,
        propertyCode: owner,
        accountLast4: last4For(id),
        balance: fromCents(target),
        availableBalance: fromCents(target),
        limits: purpose === "payroll" ? { perPayment: null, dailyOutgoing: null } : purpose === "reserve" ? RESERVE_LIMITS : LIMITS[brand],
        usedToday,
        status: "active",
      });
    }
  }
  return { accounts, txns: txns.sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)) };
}

const ACTIVITY = buildActivity();

export const VIRTUAL_ACCOUNTS: VirtualAccount[] = ACTIVITY.accounts;
export const VIRTUAL_ACCOUNT_TXNS: VirtualAccountTxn[] = ACTIVITY.txns;

export const BANK_ACCOUNTS: BankAccount[] = (["operating", "payroll", "reserve"] as BankAccountPurpose[]).map((purpose) => ({
  ...ACCOUNT_META[purpose],
  purpose,
  balance: fromCents(VIRTUAL_ACCOUNTS.filter((v) => v.purpose === purpose).reduce((s, v) => s + toCents(v.balance), 0)),
}));

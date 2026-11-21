import type { Bill, CardStatement, CardTransaction, FlexPayLoan, JournalLine, JournalSource, PropertyCode } from "@/lib/types";
import { TODAY } from "@/lib/seed/now";
import { CHART_OF_ACCOUNTS } from "@/lib/seed/chart-of-accounts";
import { achPaymentLines, billApprovedLines, cardStatementPaymentLines, cardTransactionLines, cashBackLines, flexPayDisbursementLines, flexPayRepaymentLines, type JournalEntryLine } from "@/lib/logic/journal";
import { addDays } from "@/lib/dates";
import { nextBusinessDay } from "@/lib/logic/business-days";
import { formatMonth } from "@/lib/format";
import { billPropertyLabel } from "./bills";
import { propertyName } from "./properties";

export const JOURNAL_SOURCE_LABEL: Record<JournalSource, string> = {
  "bill-approved": "Invoice approved",
  "ach-payment": "ACH payment",
  "flexpay-disbursement": "FlexPay disbursement",
  "flexpay-fee": "FlexPay fee",
  "flexpay-repayment": "FlexPay repayment",
  "card-transaction": "Card transaction",
  "card-statement-payment": "Card statement payment",
  "cash-back": "Cash back",
};

export function accountLabel(code: string): string {
  const a = CHART_OF_ACCOUNTS.find((x) => x.code === code);
  return a ? `${a.code} ${a.name}` : code;
}

function push(out: JournalLine[], date: string, reference: string, href: string | null, lines: JournalEntryLine[], fallbackLabel: string) {
  lines.forEach((l, i) => {
    out.push({
      id: `J-${reference}-${l.source}-${i}`,
      date,
      source: l.source,
      reference,
      href,
      debit: l.debit,
      credit: l.credit,
      amount: l.amount,
      propertyCode: (l.propertyCode as PropertyCode | null) ?? null,
      propertyLabel: l.propertyCode ? propertyName(l.propertyCode) : fallbackLabel,
      status: "posted",
    });
  });
}

/** One row per journal line, from the accounting rules in lib/logic/journal.ts. */
export function buildJournal(bills: Bill[], loans: FlexPayLoan[], txns: CardTransaction[], statements: CardStatement[], maxPending = 5): JournalLine[] {
  const out: JournalLine[] = [];
  for (const b of bills) {
    if (!["scheduled", "processing", "paid", "failed"].includes(b.status)) continue;
    const approvedAt = b.approvals.filter((s) => s.at).map((s) => s.at!).sort().pop() ?? b.receivedAt;
    const href = `/billpay/bills/${b.id}`;
    push(out, approvedAt.slice(0, 10), b.id, href, billApprovedLines(b.glAccount, b.total, b.propertyCode ?? null, b.allocation?.splits), billPropertyLabel(b));
    if (b.status === "paid" || b.status === "processing") {
      if (b.payment.flexpay) push(out, b.payment.payDate, b.id, href, flexPayDisbursementLines(b.total, b.payment.flexpay.fee, b.propertyCode ?? null), billPropertyLabel(b));
      else if (b.status === "paid") push(out, b.payment.settledDate ?? b.payment.vendorArrivalDate, b.id, href, achPaymentLines(b.total, b.propertyCode ?? null), billPropertyLabel(b));
    }
  }
  for (const l of loans.filter((x) => x.status === "repaid")) push(out, l.repaidDate ?? l.repayDate, l.id, `/credit/flexpay/${l.id}`, flexPayRepaymentLines(l.totalRepay, null), l.propertyLabel);
  for (const t of txns.filter((x) => x.status === "cleared" && x.glAccount)) push(out, t.date, t.id, `/card/transactions?txn=${t.id}`, cardTransactionLines(t.glAccount!, t.amount, t.propertyCode), "");
  for (const s of statements.filter((x) => x.status === "paid")) {
    push(out, s.paidDate!, s.id, "/card/statements", cardStatementPaymentLines(s.balance), `Statement ${formatMonth(s.periodStart)}`);
    push(out, s.paidDate!, s.id, "/card/statements", cashBackLines(s.cashBack), `Statement ${formatMonth(s.periodStart)}`);
  }
  out.sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  // The newest lines created today wait for the next 15-minute sync; everything else has posted.
  let pending = 0;
  for (const l of out) {
    if (l.date >= TODAY && pending < maxPending) {
      l.status = "pending";
      pending++;
    } else {
      l.postedAt = postedAtFor(l);
      l.sageDocument = sageDocumentFor(l);
    }
  }
  return out;
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

const DOC_PREFIX: Record<JournalSource, string> = {
  "bill-approved": "APBILL",
  "ach-payment": "APPYMT",
  "flexpay-disbursement": "GJ",
  "flexpay-fee": "GJ",
  "flexpay-repayment": "GJ",
  "card-transaction": "CCTXN",
  "card-statement-payment": "CCPYMT",
  "cash-back": "GJ",
};

/** Sage Intacct document number for the entry a line belongs to. Lines of one entry share it. */
export function sageDocumentFor(l: Pick<JournalLine, "reference" | "source">): string {
  return `${DOC_PREFIX[l.source]}-${100_000 + (hash(`${l.reference}:${l.source}`) % 900_000)}`;
}

/** The sync run that posted a line: one of the 15-minute runs on its date, before the last sync for today. */
function postedAtFor(l: JournalLine): string {
  const h = hash(l.id);
  const minutes = l.date >= TODAY ? 11 + 15 * (h % 36) : 7 * 60 + 11 + 15 * (h % 48);
  const month = Number(l.date.slice(5, 7));
  const offset = month >= 4 && month <= 10 ? "-04:00" : "-05:00";
  const hh = String(Math.floor(minutes / 60)).padStart(2, "0");
  const mm = String(minutes % 60).padStart(2, "0");
  return `${l.date}T${hh}:${mm}:00${offset}`;
}

/** The business day a journal line posts to Sage Intacct. */
export function postedOn(date: string): string {
  return nextBusinessDay(addDays(date, 1));
}

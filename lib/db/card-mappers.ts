// Card area: conversions between the UI's types (lib/types.ts, dollars) and
// spend.cards / card_transactions / statements / cashback rows (cents).
// Pure functions. The seed generator uses the "to row" direction, the
// Supabase repositories "from row"; __tests__/db-card-expense-mappers.test.ts
// checks the whole seed round-trips unchanged.

import type { AtmosCard, CardStatement, CardTransaction, PropertyCode, PropertyOwner } from "@/lib/types";
import type { CardRow, CardTransactionRow, CardType as DbCardType, CashbackRow, Json, PaymentEventRow, PaymentRow, StatementRow } from "./types";
import { centsToDollars, dollarsToCents, nullableCentsToDollars, nullableDollarsToCents } from "./cents";
import { etParts, fromEtWallClock } from "./et-time";

// --- Rates -------------------------------------------------------------------

/** 0.02 → 200 bps. Rates live on each transaction row, so a rule change is data, not a migration. */
export function rateToBps(rate: number): number {
  return Math.round(rate * 10_000);
}

export function bpsToRate(bps: number): number {
  return bps / 10_000;
}

// --- Cards -------------------------------------------------------------------

export function cardTypeToDb(t: AtmosCard["type"]): DbCardType {
  return t.replace(/-/g, "_") as DbCardType;
}

export function cardTypeFromDb(t: DbCardType): AtmosCard["type"] {
  return t.replace(/_/g, "-") as AtmosCard["type"];
}

type CardDetails = {
  merchantLock?: AtmosCard["merchantLock"];
  frequency?: AtmosCard["frequency"];
  expectedNextCharge?: { date: string; amountCents: number } | null;
  allocation?: AtmosCard["allocation"];
};

/** Resolves UI ids (seed keys like "u-dana", "C-01", "NYC-MID") to row ids. */
export type CardIdResolver = {
  member(uiId: string): string | null;
  property(code: string): string | null;
  card(uiId: string): string | null;
};

export type CardRowInput = Omit<CardRow, "created_at" | "updated_at">;

export function cardToRow(card: AtmosCard, id: string, companyId: string, ids: CardIdResolver): CardRowInput {
  const details: CardDetails = {};
  if (card.merchantLock) details.merchantLock = card.merchantLock;
  if (card.frequency) details.frequency = card.frequency;
  if ("expectedNextCharge" in card && card.expectedNextCharge !== undefined) {
    details.expectedNextCharge = card.expectedNextCharge ? { date: card.expectedNextCharge.date, amountCents: dollarsToCents(card.expectedNextCharge.amount) } : null;
  }
  if (card.allocation) details.allocation = card.allocation;
  return {
    id,
    company_id: companyId,
    seed_key: card.id,
    property_id: card.propertyCode === "GROUP" ? null : ids.property(card.propertyCode),
    cardholder_member_id: ids.member(card.cardholderId),
    type: cardTypeToDb(card.type),
    nickname: card.nickname,
    last4: card.last4,
    issuer_card_token: null,
    monthly_limit_cents: dollarsToCents(card.monthlyLimit),
    per_charge_cap_cents: nullableDollarsToCents(card.perChargeCap ?? null),
    allowed_categories: card.allowedCategories,
    default_gl_account_code: card.glAccount ?? null,
    status: card.status,
    issued_on: card.issuedAt,
    expiry: card.expiry ?? null,
    details: details as Json,
  };
}

/** Maps row ids back to the UI's ids (seed keys when present). */
export type CardUiLookup = {
  member(rowId: string): string;
  memberName(rowId: string): string;
  property(rowId: string): PropertyCode | undefined;
};

export function cardFromRow(row: CardRow, ui: CardUiLookup): AtmosCard {
  const d = (row.details ?? {}) as CardDetails;
  const card: AtmosCard = {
    id: row.seed_key ?? row.id,
    last4: row.last4,
    type: cardTypeFromDb(row.type),
    nickname: row.nickname,
    cardholderId: row.cardholder_member_id ? ui.member(row.cardholder_member_id) : "",
    cardholderName: row.cardholder_member_id ? ui.memberName(row.cardholder_member_id) : "",
    propertyCode: (row.property_id ? ui.property(row.property_id) : undefined) ?? "GROUP",
    monthlyLimit: centsToDollars(row.monthly_limit_cents),
    allowedCategories: row.allowed_categories,
    status: row.status,
    issuedAt: row.issued_on,
  };
  if (row.expiry) card.expiry = row.expiry;
  if (d.merchantLock) card.merchantLock = d.merchantLock;
  const cap = nullableCentsToDollars(row.per_charge_cap_cents);
  if (cap !== null) card.perChargeCap = cap;
  if (d.frequency) card.frequency = d.frequency;
  if (d.expectedNextCharge !== undefined) card.expectedNextCharge = d.expectedNextCharge ? { date: d.expectedNextCharge.date, amount: centsToDollars(d.expectedNextCharge.amountCents) } : null;
  if (d.allocation) card.allocation = d.allocation;
  if (row.default_gl_account_code) card.glAccount = row.default_gl_account_code;
  return card;
}

// --- Card transactions -------------------------------------------------------

type TxnDetails = {
  flagged: boolean;
  flagReason?: string;
  receipt: boolean;
  receiptRequired: boolean;
  memoRequired: boolean;
  receiptSource?: CardTransaction["receiptSource"];
  allocationSplits?: { propertyCode: PropertyCode; percent: number; amountCents: number }[];
};

export type CardTransactionRowInput = Omit<CardTransactionRow, "created_at">;

export function txnToRow(t: CardTransaction, id: string, companyId: string, ids: CardIdResolver): CardTransactionRowInput {
  const cardId = ids.card(t.cardId);
  if (!cardId) throw new Error(`txnToRow: unknown card ${t.cardId} on ${t.id}`);
  const details: TxnDetails = { flagged: t.flagged, receipt: t.receipt, receiptRequired: t.receiptRequired, memoRequired: t.memoRequired };
  if (t.flagReason !== undefined) details.flagReason = t.flagReason;
  if (t.receiptSource) details.receiptSource = t.receiptSource;
  if (t.allocationSplits) details.allocationSplits = t.allocationSplits.map((s) => ({ propertyCode: s.propertyCode, percent: s.percent, amountCents: dollarsToCents(s.amount) }));
  return {
    id,
    company_id: companyId,
    seed_key: t.id,
    card_id: cardId,
    property_id: t.propertyCode === "GROUP" ? null : ids.property(t.propertyCode),
    allocated_property_ids: (t.allocationSplits ?? []).map((s) => ids.property(s.propertyCode)).filter((x): x is string => !!x),
    issuer_txn_id: null,
    supersedes_id: null,
    merchant: t.merchant,
    mcc: t.mcc,
    category: t.category,
    department: t.department,
    gl_account_code: t.glAccount,
    amount_cents: dollarsToCents(t.amount),
    occurred_at: fromEtWallClock(t.date, t.time),
    status: t.status,
    decline_reason: t.declineReason ?? null,
    cashback_rate_bps: rateToBps(t.cashBackRate),
    cashback_cents: dollarsToCents(t.cashBack),
    memo: t.memo,
    details: details as unknown as Json,
  };
}

export type CardSummary = Pick<AtmosCard, "id" | "last4" | "cardholderId" | "cardholderName">;

export function txnFromRow(row: CardTransactionRow, card: CardSummary, ui: Pick<CardUiLookup, "property">): CardTransaction {
  const d = (row.details ?? {}) as Partial<TxnDetails>;
  const at = etParts(row.occurred_at);
  const t: CardTransaction = {
    id: row.seed_key ?? row.id,
    merchant: row.merchant,
    mcc: row.mcc,
    category: row.category,
    department: row.department,
    glAccount: row.gl_account_code,
    amount: centsToDollars(row.amount_cents),
    date: at.date,
    time: at.time,
    cardId: card.id,
    cardLast4: card.last4,
    cardholderId: card.cardholderId,
    cardholderName: card.cardholderName,
    propertyCode: ((row.property_id ? ui.property(row.property_id) : undefined) ?? "GROUP") as PropertyOwner,
    cashBackRate: bpsToRate(row.cashback_rate_bps),
    cashBack: centsToDollars(row.cashback_cents),
    // The UI has no "reversed" state; a reversal row shows as declined.
    status: row.status === "reversed" ? "declined" : row.status,
    flagged: d.flagged ?? false,
    receipt: d.receipt ?? false,
    memo: row.memo,
    receiptRequired: d.receiptRequired ?? false,
    memoRequired: d.memoRequired ?? false,
  };
  if (d.allocationSplits) t.allocationSplits = d.allocationSplits.map((s) => ({ propertyCode: s.propertyCode, percent: s.percent, amount: centsToDollars(s.amountCents) }));
  if (d.receiptSource) t.receiptSource = d.receiptSource;
  if (row.decline_reason !== null) t.declineReason = row.decline_reason;
  if (d.flagReason !== undefined) t.flagReason = d.flagReason;
  return t;
}

/**
 * Issuer rows are append-only: a clear or reversal is a new row that
 * supersedes the earlier one. The UI shows only the latest row of each chain.
 */
export function latestTransactions<T extends Pick<CardTransactionRow, "id" | "supersedes_id">>(rows: T[]): T[] {
  const superseded = new Set(rows.map((r) => r.supersedes_id).filter((x): x is string => !!x));
  return rows.filter((r) => !superseded.has(r.id));
}

// --- Statements, statement payments and cash back ----------------------------

export type StatementRows = {
  statement: Omit<StatementRow, "closed_at">;
  payment: Omit<PaymentRow, "created_at"> | null;
  paymentEvent: Omit<PaymentEventRow, "id"> | null;
  cashback: Omit<CashbackRow, "id" | "created_at"> | null;
};

/** Paid statements get a statement payment with a settled event (status lives in payment_events, not on the statement). */
export function statementToRows(s: CardStatement, id: string, paymentId: string, companyId: string): StatementRows {
  const paid = s.status === "paid" && s.paidDate;
  return {
    statement: {
      id,
      company_id: companyId,
      seed_key: s.id,
      period_start: s.periodStart,
      period_end: s.periodEnd,
      due_date: s.dueDate,
      balance_cents: dollarsToCents(s.balance),
      cashback_cents: dollarsToCents(s.cashBack),
      supersedes_id: null,
    },
    payment: paid
      ? {
          id: paymentId,
          company_id: companyId,
          seed_key: `pay-${s.id}`,
          kind: "card_statement",
          invoice_id: null,
          statement_id: id,
          property_id: null,
          method: "ach",
          rail: null,
          direction: "out",
          amount_cents: dollarsToCents(s.balance),
          fee_cents: 0,
          scheduled_for: s.paidDate!,
          from_account_ref: null,
          partner_payment_id: null,
          supersedes_id: null,
          created_by: null,
        }
      : null,
    paymentEvent: paid ? { company_id: companyId, payment_id: paymentId, status: "settled", trace_number: null, return_code: null, occurred_at: fromEtWallClock(s.paidDate!, "09:00"), note: null } : null,
    cashback: s.cashBack ? { company_id: companyId, kind: "earned", card_transaction_id: null, statement_id: id, rate_bps: null, amount_cents: dollarsToCents(s.cashBack), entry_date: s.periodEnd, note: null } : null,
  };
}

/** Paid when a statement payment settled; otherwise due until the due date, then overdue. */
export function statementFromRow(row: StatementRow, settledAt: string | null, today: string): CardStatement {
  const paidDate = settledAt ? etParts(settledAt).date : null;
  return {
    id: row.seed_key ?? row.id,
    periodStart: row.period_start,
    periodEnd: row.period_end,
    balance: centsToDollars(row.balance_cents),
    cashBack: centsToDollars(row.cashback_cents),
    dueDate: row.due_date,
    status: paidDate ? "paid" : today <= row.due_date ? "due" : "overdue",
    paidDate,
  };
}

/** The newest version of each statement (a correction supersedes the original). */
export function latestStatements(rows: StatementRow[]): StatementRow[] {
  return latestTransactions(rows);
}

export type CashbackEntry = { id: string; kind: CashbackRow["kind"]; amount: number; date: string; statementId: string | null; rate: number | null; note: string | null };

export function cashbackFromRow(row: CashbackRow, statementUiId: (id: string) => string): CashbackEntry {
  return {
    id: row.id,
    kind: row.kind,
    amount: centsToDollars(row.amount_cents),
    date: row.entry_date,
    statementId: row.statement_id ? statementUiId(row.statement_id) : null,
    rate: row.rate_bps === null ? null : bpsToRate(row.rate_bps),
    note: row.note,
  };
}

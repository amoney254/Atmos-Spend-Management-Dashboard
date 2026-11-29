// Expenses area: conversions between the UI's types (dollars) and
// spend.expenses / receipts / receipt_matches / reimbursements / policies
// rows (cents). Pure functions, round-trip tested against the seed.

import type { Expense, ExpensePolicy, PropertyCode, ReceiptInboxItem, ReimbursementBatch } from "@/lib/types";
import type { ExpenseRow, Json, PolicyRow, ReceiptMatchRow, ReceiptRow, ReimbursementRow } from "./types";
import { centsToDollars, dollarsToCents } from "./cents";
import { toEtIso } from "./et-time";

// --- Policies ----------------------------------------------------------------

export function policyToRow(p: ExpensePolicy, companyId: string): Omit<PolicyRow, "id" | "created_at" | "updated_at"> {
  return { company_id: companyId, category: p.category, limit_cents: dollarsToCents(p.limit), receipt_threshold_cents: dollarsToCents(p.receiptThreshold), allowed: p.allowed };
}

export function policyFromRow(row: Pick<PolicyRow, "category" | "limit_cents" | "receipt_threshold_cents" | "allowed">): ExpensePolicy {
  return { category: row.category, limit: centsToDollars(row.limit_cents), receiptThreshold: centsToDollars(row.receipt_threshold_cents), allowed: row.allowed };
}

// --- Expenses ----------------------------------------------------------------

type ExpenseDetails = {
  reportId: string;
  /** Receipt state from the source system; a receipts row also counts as attached. */
  receipt: Expense["receipt"];
  /** Expected ACH date for approved out-of-pocket expenses not yet in a batch. */
  reimbursementDate?: string | null;
};

export type ExpenseIdResolver = {
  member(uiId: string): string | null;
  property(code: string): string | null;
  cardTransaction(uiId: string): string | null;
};

export type ExpenseRowInput = Omit<ExpenseRow, "created_at" | "updated_at">;

export function expenseToRow(e: Expense, id: string, companyId: string, ids: ExpenseIdResolver): ExpenseRowInput {
  const member = ids.member(e.employeeId);
  const property = ids.property(e.propertyCode);
  if (!member || !property) throw new Error(`expenseToRow: unknown member or property on ${e.id}`);
  const details: ExpenseDetails = { reportId: e.reportId, receipt: e.receipt };
  if (e.reimbursement && !e.reimbursement.batchId && e.reimbursement.date) details.reimbursementDate = e.reimbursement.date;
  return {
    id,
    company_id: companyId,
    seed_key: e.id,
    member_id: member,
    property_id: property,
    merchant: e.merchant,
    amount_cents: dollarsToCents(e.amount),
    expense_date: e.date,
    category: e.category,
    source: e.source,
    card_transaction_id: e.cardTransactionId ? ids.cardTransaction(e.cardTransactionId) : null,
    policy_status: e.policyStatus,
    memo: e.memo,
    approval_status: e.approvalStatus,
    details: details as unknown as Json,
  };
}

export type ExpenseUiLookup = {
  member(rowId: string): string;
  memberName(rowId: string): string;
  property(rowId: string): PropertyCode | undefined;
  cardTransaction(rowId: string): string;
};

/** A batch is paid once its ACH date has passed; until then it's scheduled. */
export function batchStatus(achDate: string, today: string): ReimbursementBatch["status"] {
  return achDate < today ? "paid" : "scheduled";
}

export function expenseFromRow(row: ExpenseRow, ui: ExpenseUiLookup, opts: { hasReceiptRow: boolean; reimbursement?: Pick<ReimbursementRow, "ach_date" | "batch_ref">; today: string }): Expense {
  const d = (row.details ?? {}) as Partial<ExpenseDetails>;
  const e: Expense = {
    id: row.seed_key ?? row.id,
    employeeId: ui.member(row.member_id),
    employeeName: ui.memberName(row.member_id),
    merchant: row.merchant,
    amount: centsToDollars(row.amount_cents),
    date: row.expense_date,
    category: row.category,
    propertyCode: ui.property(row.property_id) as PropertyCode,
    source: row.source,
    receipt: opts.hasReceiptRow || d.receipt === "attached" ? "attached" : "missing",
    policyStatus: row.policy_status,
    reportId: d.reportId ?? "",
    memo: row.memo,
    approvalStatus: row.approval_status,
  };
  if (row.card_transaction_id) e.cardTransactionId = ui.cardTransaction(row.card_transaction_id);
  if (row.source === "out-of-pocket") {
    const r = opts.reimbursement;
    if (r?.batch_ref) e.reimbursement = { status: batchStatus(r.ach_date, opts.today) === "paid" ? "paid" : "approved", date: r.ach_date, batchId: r.batch_ref };
    else if (row.approval_status === "approved") e.reimbursement = { status: "approved", date: d.reimbursementDate ?? null, batchId: null };
    else e.reimbursement = { status: "submitted", date: null, batchId: null };
  }
  return e;
}

// --- Reimbursements ----------------------------------------------------------

type ReimbursementDetails = { position: number; stipendId?: string; name?: string };

export type ReimbursementRowInput = Omit<ReimbursementRow, "id" | "created_at">;

/** One row per batched expense and per stipend payment; batches are rows grouped by batch_ref. */
export function batchesToRows(batches: ReimbursementBatch[], expenses: Expense[], companyId: string, ids: Pick<ExpenseIdResolver, "member"> & { expense(uiId: string): string | null }): ReimbursementRowInput[] {
  const byId = new Map(expenses.map((e) => [e.id, e]));
  const rows: ReimbursementRowInput[] = [];
  for (const b of batches) {
    let position = 0;
    for (const eid of b.expenseIds) {
      const e = byId.get(eid);
      const member = e && ids.member(e.employeeId);
      if (!e || !member) throw new Error(`batchesToRows: unknown expense ${eid} in ${b.id}`);
      rows.push({ company_id: companyId, member_id: member, expense_id: ids.expense(eid), batch_ref: b.id, amount_cents: dollarsToCents(e.amount), ach_date: b.achDate, payment_id: null, supersedes_id: null, details: { position: position++ } as Json });
    }
    for (const s of b.stipends ?? []) {
      const member = ids.member(s.employeeId);
      if (!member) throw new Error(`batchesToRows: unknown stipend recipient ${s.employeeId}`);
      rows.push({ company_id: companyId, member_id: member, expense_id: null, batch_ref: b.id, amount_cents: dollarsToCents(s.amount), ach_date: b.achDate, payment_id: null, supersedes_id: null, details: { position: position++, stipendId: s.stipendId, name: s.name } as Json });
    }
  }
  return rows;
}

export function batchesFromRows(rows: ReimbursementRow[], ui: Pick<ExpenseUiLookup, "member" | "memberName"> & { expense(rowId: string): string }, today: string): ReimbursementBatch[] {
  const groups = new Map<string, ReimbursementRow[]>();
  for (const r of latestReimbursements(rows)) {
    if (!r.batch_ref) continue;
    const g = groups.get(r.batch_ref);
    if (g) g.push(r);
    else groups.set(r.batch_ref, [r]);
  }
  const pos = (r: ReimbursementRow) => ((r.details ?? {}) as Partial<ReimbursementDetails>).position ?? 0;
  const out: ReimbursementBatch[] = [];
  for (const [id, list] of groups) {
    list.sort((a, b) => pos(a) - pos(b));
    const achDate = list[0].ach_date;
    const expenseRows = list.filter((r) => r.expense_id);
    const stipendRows = list.filter((r) => !r.expense_id);
    const batch: ReimbursementBatch = {
      id,
      achDate,
      status: batchStatus(achDate, today),
      expenseIds: expenseRows.map((r) => ui.expense(r.expense_id!)),
      total: centsToDollars(list.reduce((s, r) => s + Number(r.amount_cents), 0)),
    };
    if (stipendRows.length) {
      batch.stipends = stipendRows.map((r) => {
        const d = (r.details ?? {}) as Partial<ReimbursementDetails>;
        return { stipendId: d.stipendId ?? "", name: d.name ?? "", employeeId: ui.member(r.member_id), employeeName: ui.memberName(r.member_id), amount: centsToDollars(r.amount_cents) };
      });
    }
    out.push(batch);
  }
  return out.sort((a, b) => b.achDate.localeCompare(a.achDate));
}

/** Corrections are new rows that supersede the original; only the newest counts. */
export function latestReimbursements(rows: ReimbursementRow[]): ReimbursementRow[] {
  const superseded = new Set(rows.map((r) => r.supersedes_id).filter((x): x is string => !!x));
  return rows.filter((r) => !superseded.has(r.id));
}

// --- Receipts inbox ----------------------------------------------------------

export type ReceiptRowInput = Omit<ReceiptRow, "uploaded_at"> & { uploaded_at: string };

export function receiptStorageKeyForSeed(item: Pick<ReceiptInboxItem, "id" | "fileName">): string {
  return `seed/${item.id}/${item.fileName}`;
}

export function receiptToRow(
  item: ReceiptInboxItem,
  id: string,
  companyId: string,
  ids: { memberByName(name: string): string | null; property(code: string): string | null; cardTransaction(uiId: string): string | null },
  propertyCode: PropertyCode | null
): ReceiptRowInput {
  return {
    id,
    company_id: companyId,
    seed_key: item.id,
    property_id: propertyCode ? ids.property(propertyCode) : null,
    storage_key: receiptStorageKeyForSeed(item),
    file_name: item.fileName,
    content_type: item.fileName.endsWith(".pdf") ? "application/pdf" : "image/jpeg",
    uploaded_by: ids.memberByName(item.uploadedBy),
    merchant: item.merchant,
    amount_cents: dollarsToCents(item.amount),
    receipt_date: item.date,
    expense_id: null,
    card_transaction_id: item.matchedTransactionId ? ids.cardTransaction(item.matchedTransactionId) : null,
    uploaded_at: item.uploadedAt,
  };
}

/** The newest match for each receipt (receipt_matches is append-only). */
export function latestMatches(matches: ReceiptMatchRow[]): Map<string, ReceiptMatchRow> {
  const m = new Map<string, ReceiptMatchRow>();
  for (const x of matches) {
    const cur = m.get(x.receipt_id);
    if (!cur || Date.parse(x.at) > Date.parse(cur.at) || (x.at === cur.at && x.id > cur.id)) m.set(x.receipt_id, x);
  }
  return m;
}

export function receiptFromRow(row: ReceiptRow, latestMatch: ReceiptMatchRow | undefined, ui: Pick<ExpenseUiLookup, "memberName" | "cardTransaction">): ReceiptInboxItem {
  const txn = latestMatch ? latestMatch.card_transaction_id : row.card_transaction_id;
  return {
    id: row.seed_key ?? row.id,
    fileName: row.file_name,
    uploadedBy: row.uploaded_by ? ui.memberName(row.uploaded_by) : "",
    uploadedAt: toEtIso(row.uploaded_at),
    merchant: row.merchant ?? "",
    amount: row.amount_cents === null ? 0 : centsToDollars(row.amount_cents),
    date: row.receipt_date ?? toEtIso(row.uploaded_at).slice(0, 10),
    matchedTransactionId: txn ? ui.cardTransaction(txn) : null,
  };
}

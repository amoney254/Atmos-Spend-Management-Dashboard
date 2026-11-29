import type { Expense } from "@/lib/types";
import type { ExpenseRow, PolicyRow, ReceiptMatchRow, ReceiptRow, ReimbursementRow } from "@/lib/db/types";
import { batchesFromRows, expenseFromRow, latestMatches, latestReimbursements, policyFromRow, receiptFromRow } from "@/lib/db/expense-mappers";
import { dollarsToCents } from "@/lib/db/cents";
import { TODAY } from "@/lib/seed/now";
import type { ActionResult, ExpenseRepository } from "../types";
import { chunk, fetchAll, rowIdFor, rpcFailure, seedKeysFor, type Lookups, type SpendSupabaseClient } from "./shared";

/** Expenses area through PostgREST as the signed-in user (RLS decides what's visible). */
export function createSupabaseExpenses(supabase: SpendSupabaseClient, companyId: string, lookups: () => Promise<Lookups>): ExpenseRepository {
  const expenseRows = () => fetchAll<ExpenseRow>((f, t) => supabase.from("expenses").select("*").eq("company_id", companyId).order("expense_date", { ascending: false }).order("seed_key", { ascending: false }).order("id").range(f, t));
  const reimbursementRows = () => fetchAll<ReimbursementRow>((f, t) => supabase.from("reimbursements").select("*").eq("company_id", companyId).order("ach_date", { ascending: false }).order("id").range(f, t));

  async function toExpenses(rows: ExpenseRow[]): Promise<Expense[]> {
    if (!rows.length) return [];
    const ids = rows.map((r) => r.id);
    const [ui, receipts, reimbursements, txnKeys] = await Promise.all([
      lookups(),
      Promise.all(chunk(ids, 150).map((c) => fetchAll<{ expense_id: string | null }>((f, t) => supabase.from("receipts").select("expense_id").in("expense_id", c).order("id").range(f, t)))).then((x) => x.flat()),
      Promise.all(chunk(ids, 150).map((c) => fetchAll<ReimbursementRow>((f, t) => supabase.from("reimbursements").select("*").in("expense_id", c).order("id").range(f, t)))).then((x) => latestReimbursements(x.flat())),
      seedKeysFor(supabase, "card_transactions", rows.map((r) => r.card_transaction_id).filter((x): x is string => !!x)),
    ]);
    const withReceipt = new Set(receipts.map((r) => r.expense_id));
    const reimbursementBy = new Map(reimbursements.filter((r) => r.expense_id).map((r) => [r.expense_id!, r]));
    const lookup = { ...ui, cardTransaction: (id: string) => txnKeys.get(id) ?? id };
    return rows.map((r) => expenseFromRow(r, lookup, { hasReceiptRow: withReceipt.has(r.id), reimbursement: reimbursementBy.get(r.id), today: TODAY }));
  }

  return {
    async listExpenses() {
      return toExpenses(await expenseRows());
    },

    async listReceipts() {
      const rows = await fetchAll<ReceiptRow>((f, t) => supabase.from("receipts").select("*").eq("company_id", companyId).is("expense_id", null).order("uploaded_at", { ascending: false }).order("id").range(f, t));
      if (!rows.length) return [];
      const [ui, matches] = await Promise.all([
        lookups(),
        Promise.all(chunk(rows.map((r) => r.id), 150).map((c) => fetchAll<ReceiptMatchRow>((f, t) => supabase.from("receipt_matches").select("*").in("receipt_id", c).order("at").range(f, t)))).then((x) => x.flat()),
      ]);
      const latest = latestMatches(matches);
      const txnIds = [...rows.map((r) => r.card_transaction_id), ...matches.map((m) => m.card_transaction_id)].filter((x): x is string => !!x);
      const txnKeys = await seedKeysFor(supabase, "card_transactions", txnIds);
      const lookup = { memberName: ui.memberName, cardTransaction: (id: string) => txnKeys.get(id) ?? id };
      return rows.map((r) => receiptFromRow(r, latest.get(r.id), lookup));
    },

    async listPolicies() {
      const rows = await fetchAll<PolicyRow>((f, t) => supabase.from("policies").select("*").eq("company_id", companyId).order("created_at").order("id").range(f, t));
      return rows.map(policyFromRow);
    },

    async listReimbursementBatches() {
      const rows = await reimbursementRows();
      const [ui, expenseKeys] = await Promise.all([lookups(), seedKeysFor(supabase, "expenses", rows.map((r) => r.expense_id).filter((x): x is string => !!x))]);
      return batchesFromRows(rows, { member: ui.member, memberName: ui.memberName, expense: (id) => expenseKeys.get(id) ?? id }, TODAY);
    },

    async decide(expenseId, decision): Promise<ActionResult<Expense>> {
      const id = await rowIdFor(supabase, "expenses", companyId, expenseId);
      if (!id) return { ok: false, code: "not_found", message: "expense not found" };
      const { error } = await supabase.rpc("decide_expense", { p_expense: id, p_decision: decision });
      if (error) return rpcFailure(error);
      const { data, error: readError } = await supabase.from("expenses").select("*").eq("id", id).single();
      if (readError) return rpcFailure(readError);
      return { ok: true, value: (await toExpenses([data]))[0] };
    },

    async attachReceipt(expenseId, file) {
      const id = await rowIdFor(supabase, "expenses", companyId, expenseId);
      if (!id) return { ok: false, code: "not_found", message: "expense not found" };
      const { data, error } = await supabase.rpc("attach_expense_receipt", { p_expense: id, p_storage_key: file.storageKey, p_file_name: file.fileName, p_content_type: file.contentType });
      return error ? rpcFailure(error) : { ok: true, value: { receiptId: data as string } };
    },

    async matchReceipt(receiptId, transactionId) {
      const id = await rowIdFor(supabase, "receipts", companyId, receiptId);
      if (!id) return { ok: false, code: "not_found", message: "receipt not found" };
      const txn = transactionId ? await rowIdFor(supabase, "card_transactions", companyId, transactionId) : null;
      if (transactionId && !txn) return { ok: false, code: "not_found", message: "transaction not found" };
      const { error } = await supabase.rpc("match_receipt", { p_receipt: id, p_card_transaction: txn });
      return error ? rpcFailure(error) : { ok: true, value: null };
    },

    async savePolicy(policy) {
      // policies_update / policies_insert RLS: settings managers only; the audit trigger logs the change.
      const row = { limit_cents: dollarsToCents(policy.limit), receipt_threshold_cents: dollarsToCents(policy.receiptThreshold), allowed: policy.allowed };
      const { data, error } = await supabase.from("policies").update(row).eq("company_id", companyId).eq("category", policy.category).select("*");
      if (error) return rpcFailure(error);
      if (!data?.length) {
        const ins = await supabase.from("policies").insert({ company_id: companyId, category: policy.category, ...row }).select("*").single();
        if (ins.error) return rpcFailure(ins.error);
        return { ok: true, value: policyFromRow(ins.data) };
      }
      return { ok: true, value: policyFromRow(data[0]) };
    },
  };
}

import type { Expense, ExpensePolicy, ReceiptInboxItem, ReimbursementBatch, User } from "@/lib/types";
import type { ExpenseRepository } from "../types";
import { APPROVING_ROLES, fail, needsMfa, ok, seesProperty, SETTINGS_ROLES } from "./rules";

export type SeedExpenseData = { expenses: Expense[]; receipts: ReceiptInboxItem[]; policies: ExpensePolicy[]; batches: ReimbursementBatch[] };

/** In-memory expenses repository (arrays are owned by the caller and mutated in place). */
export function createSeedExpenses(data: SeedExpenseData, actor: () => User | undefined, mfaVerified: boolean): ExpenseRepository & { files: Map<string, string> } {
  const files = new Map<string, string>(); // receipt id -> storage key
  const canSee = (me: User, e: Expense) => e.employeeId === me.id || seesProperty(me, e.propertyCode);

  return {
    files,
    async listExpenses() {
      const me = actor();
      return me ? structuredClone(data.expenses.filter((e) => canSee(me, e))) : [];
    },
    async listReceipts() {
      return actor() ? structuredClone(data.receipts) : [];
    },
    async listPolicies() {
      return actor() ? structuredClone(data.policies) : [];
    },
    async listReimbursementBatches() {
      const me = actor();
      return me?.scope === "all" ? structuredClone(data.batches) : [];
    },

    async decide(expenseId, decision) {
      const me = actor();
      const e = data.expenses.find((x) => x.id === expenseId);
      if (!me || !e || !canSee(me, e)) return fail("not_found", "expense not found");
      if (!APPROVING_ROLES.has(me.role) || !seesProperty(me, e.propertyCode)) return fail("forbidden", "your role cannot approve expenses");
      if (e.employeeId === me.id) return fail("forbidden", "you can't approve your own expense");
      if (needsMfa(me, mfaVerified)) return fail("mfa_required", "mfa_required");
      if (e.approvalStatus !== "submitted") return fail("invalid", `expense is already ${e.approvalStatus}`);
      e.approvalStatus = decision;
      if (decision === "approved" && e.source === "out-of-pocket" && e.reimbursement?.status === "submitted") e.reimbursement = { ...e.reimbursement, status: "approved" };
      return ok(structuredClone(e));
    },

    async attachReceipt(expenseId, file) {
      const me = actor();
      const e = data.expenses.find((x) => x.id === expenseId);
      if (!me || !e || !canSee(me, e)) return fail("not_found", "expense not found");
      if (!file.storageKey || !file.fileName.trim()) return fail("invalid", "invalid file");
      const id = `RX-${files.size + 1}`;
      files.set(id, file.storageKey);
      e.receipt = "attached";
      if (e.policyStatus === "missing-receipt") e.policyStatus = "within-policy";
      return ok({ receiptId: id });
    },

    async matchReceipt(receiptId, transactionId) {
      const me = actor();
      const r = data.receipts.find((x) => x.id === receiptId);
      if (!me || !r) return fail("not_found", "receipt not found");
      r.matchedTransactionId = transactionId;
      return ok(null);
    },

    async savePolicy(policy) {
      const me = actor();
      if (!me || !SETTINGS_ROLES.has(me.role)) return fail("forbidden", "only admins can change expense policies");
      if (policy.limit < 0 || policy.receiptThreshold < 0) return fail("invalid", "amounts can't be negative");
      const i = data.policies.findIndex((p) => p.category === policy.category);
      if (i === -1) data.policies.push(structuredClone(policy));
      else data.policies[i] = structuredClone(policy);
      return ok(structuredClone(policy));
    },
  };
}

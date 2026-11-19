"use client";

import type { Expense, ExpensePolicy, ReceiptInboxItem } from "@/lib/types";
import { EXPENSES, EXPENSE_POLICIES, RECEIPTS, REIMBURSEMENT_BATCHES } from "@/lib/seed/expenses";
import { createStore } from "./create-store";

export const expensesStore = createStore<Expense[]>(EXPENSES);
export const receiptsStore = createStore<ReceiptInboxItem[]>(RECEIPTS);
export const expensePoliciesStore = createStore<ExpensePolicy[]>(EXPENSE_POLICIES);
export const batchesStore = createStore(REIMBURSEMENT_BATCHES);

export const useExpenses = expensesStore.useStore;
export const useReceipts = receiptsStore.useStore;
export const useExpensePolicies = expensePoliciesStore.useStore;
export const useBatches = batchesStore.useStore;

export function setExpenseApproval(id: string, status: Expense["approvalStatus"]) {
  expensesStore.setState((es) =>
    es.map((e) => {
      if (e.id !== id) return e;
      const reimbursement = e.source === "out-of-pocket" && e.reimbursement && status === "approved" && e.reimbursement.status === "submitted" ? { ...e.reimbursement, status: "approved" as const } : e.reimbursement;
      return { ...e, approvalStatus: status, reimbursement };
    })
  );
}

export function attachExpenseReceipt(id: string) {
  expensesStore.setState((es) => es.map((e) => (e.id === id ? { ...e, receipt: "attached", policyStatus: e.policyStatus === "missing-receipt" ? "within-policy" : e.policyStatus } : e)));
}

export function matchReceipt(receiptId: string, transactionId: string | null) {
  receiptsStore.setState((rs) => rs.map((r) => (r.id === receiptId ? { ...r, matchedTransactionId: transactionId } : r)));
}

export function saveExpensePolicy(policy: ExpensePolicy) {
  expensePoliciesStore.setState((ps) => ps.map((p) => (p.category === policy.category ? policy : p)));
}

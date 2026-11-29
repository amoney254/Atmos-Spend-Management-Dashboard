"use client";

// Expense actions from the UI. Seed mode: in-memory as before. Supabase mode:
// also saved through app/actions/expenses.ts, rolled back on failure. Receipt
// files go to object storage on the server (lib/storage), never from here.

import type { Expense } from "@/lib/types";
import { decideExpenseAction, matchReceiptAction, uploadExpenseReceiptAction } from "@/app/actions/expenses";
import { attachExpenseReceipt, expensesStore, matchReceipt, receiptsStore, setExpenseApproval } from "./expenses-store";
import { persist } from "./persist";

const expense = (id: string) => expensesStore.getState().find((e) => e.id === id);
const restoreExpense = (e: Expense | undefined) => () => e && expensesStore.setState((es) => es.map((x) => (x.id === e.id ? e : x)));

export function decideExpense(id: string, status: "approved" | "rejected") {
  const before = expense(id);
  setExpenseApproval(id, status);
  persist(() => decideExpenseAction(id, status), restoreExpense(before));
}

/** Marks the receipt attached right away; in supabase mode uploads the file and records it. */
export function attachReceiptFile(id: string, file: File | null | undefined) {
  const before = expense(id);
  attachExpenseReceipt(id);
  if (!file) return;
  persist(() => {
    const form = new FormData();
    form.set("expenseId", id);
    form.set("file", file);
    return uploadExpenseReceiptAction(form);
  }, restoreExpense(before));
}

export function matchInboxReceipt(receiptId: string, transactionId: string | null) {
  const before = receiptsStore.getState().find((r) => r.id === receiptId);
  matchReceipt(receiptId, transactionId);
  persist(() => matchReceiptAction(receiptId, transactionId), () => before && receiptsStore.setState((rs) => rs.map((r) => (r.id === receiptId ? before : r))));
}

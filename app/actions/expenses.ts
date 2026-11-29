"use server";

import { DATA_SOURCE } from "@/lib/env";
import { getRepositories } from "@/lib/server/repositories";
import { getReceiptStorage } from "@/lib/server/storage";
import { requireViewer } from "@/lib/auth/server";
import { checkReceiptFile, receiptKey } from "@/lib/storage/receipts";
import type { ActionResult } from "@/lib/repositories/types";
import type { Expense, ExpensePolicy } from "@/lib/types";
import { invalid, isId, isMoney, isText } from "@/lib/server/action-input";

const SEED_ONLY = "Expense changes are only saved when NEXT_PUBLIC_DATA_SOURCE=supabase.";

async function run<T>(name: string, fn: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    return await fn();
  } catch (e) {
    console.error(name, e);
    return { ok: false, code: "error", message: "Couldn't save. Try again." };
  }
}

export async function decideExpenseAction(expenseId: string, decision: "approved" | "rejected"): Promise<ActionResult<Expense>> {
  if (DATA_SOURCE !== "supabase") return invalid(SEED_ONLY);
  if (!isId(expenseId)) return invalid("invalid expense");
  if (decision !== "approved" && decision !== "rejected") return invalid("invalid decision");
  const repos = await getRepositories();
  return run("decideExpenseAction", () => repos.expenses.decide(expenseId, decision));
}

/**
 * Upload a receipt for an expense: puts the file in object storage (under
 * <company>/<user>/...), then records it against the expense. If recording
 * fails the file is deleted again, so storage doesn't collect orphans.
 */
export async function uploadExpenseReceiptAction(formData: FormData): Promise<ActionResult<{ receiptId: string }>> {
  if (DATA_SOURCE !== "supabase") return invalid(SEED_ONLY);
  const expenseId = formData.get("expenseId");
  const file = formData.get("file");
  if (!isId(expenseId)) return invalid("invalid expense");
  if (!(file instanceof File)) return invalid("choose a file");
  const check = checkReceiptFile(file);
  if (!check.ok) return { ok: false, code: "invalid", message: check.message };

  const viewer = await requireViewer();
  const repos = await getRepositories();
  const storage = await getReceiptStorage();
  const key = receiptKey(repos.companyId, viewer.user.id, file.name);
  return run("uploadExpenseReceiptAction", async () => {
    await storage.put({ key, body: file, contentType: file.type });
    const res = await repos.expenses.attachReceipt(expenseId, { storageKey: key, fileName: file.name.slice(0, 255), contentType: file.type });
    if (!res.ok) await storage.delete(key).catch((e) => console.error("uploadExpenseReceiptAction: cleanup", e));
    return res;
  });
}

export async function matchReceiptAction(receiptId: string, transactionId: string | null): Promise<ActionResult> {
  if (DATA_SOURCE !== "supabase") return invalid(SEED_ONLY);
  if (!isId(receiptId) || (transactionId !== null && !isId(transactionId))) return invalid("invalid receipt");
  const repos = await getRepositories();
  return run("matchReceiptAction", () => repos.expenses.matchReceipt(receiptId, transactionId));
}

export async function saveExpensePolicyAction(policy: ExpensePolicy): Promise<ActionResult<ExpensePolicy>> {
  if (DATA_SOURCE !== "supabase") return invalid(SEED_ONLY);
  if (!policy || !isText(policy.category, 100) || !policy.category.trim() || !isMoney(policy.limit) || !isMoney(policy.receiptThreshold) || typeof policy.allowed !== "boolean") return invalid("invalid policy");
  const repos = await getRepositories();
  return run("saveExpensePolicyAction", () => repos.expenses.savePolicy({ category: policy.category, limit: policy.limit, receiptThreshold: policy.receiptThreshold, allowed: policy.allowed }));
}

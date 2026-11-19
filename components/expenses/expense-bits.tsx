import { Pill, type PillTone } from "@/components/primitives/pill";
import type { Expense, ExpensePolicyStatus } from "@/lib/types";

export const POLICY_LABEL: Record<ExpensePolicyStatus, string> = { "within-policy": "Within policy", "over-limit": "Over limit", "missing-receipt": "Missing receipt", "category-not-allowed": "Category not allowed" };
const POLICY_TONE: Record<ExpensePolicyStatus, PillTone> = { "within-policy": "positive", "over-limit": "negative", "missing-receipt": "warning", "category-not-allowed": "negative" };

export function PolicyPill({ status }: { status: ExpensePolicyStatus }) {
  return <Pill tone={POLICY_TONE[status]}>{POLICY_LABEL[status]}</Pill>;
}

export function reimbursementLabel(e: Expense): string {
  if (e.source !== "out-of-pocket" || !e.reimbursement) return "—";
  const r = e.reimbursement;
  return r.status === "paid" ? "Paid by ACH" : r.status === "approved" ? "Approved" : "Submitted";
}

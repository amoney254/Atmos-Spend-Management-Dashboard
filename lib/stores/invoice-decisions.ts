"use client";

// Approve / send back from the UI. Applies the change to the in-memory store
// right away (exactly as before), and when NEXT_PUBLIC_DATA_SOURCE=supabase
// also saves it through decideInvoiceAction. The saved invoice replaces the
// optimistic one; on failure the invoice is put back and a toast explains.

import type { Bill } from "@/lib/types";
import { DATA_SOURCE } from "@/lib/env";
import { decideInvoiceAction } from "@/app/actions/invoices";
import type { DecisionInput, DecisionResult } from "@/lib/repositories/types";
import { approveBill, billsStore, sendBackBill, type ApproveOutcome } from "./billpay-store";
import { toast } from "./toast-store";

const FAILURE: Record<Exclude<DecisionResult, { ok: true }>["code"], string> = {
  mfa_required: "Verify your authenticator code, then try again.",
  forbidden: "You can't approve this invoice.",
  not_found: "This invoice isn't available to you.",
  invalid: "This invoice changed. Refresh and try again.",
  error: "Couldn't save. Try again.",
};

function replaceBill(bill: Bill, id = bill.id) {
  billsStore.setState((bills) => bills.map((b) => (b.id === id ? bill : b)));
}

function persist(before: Bill | undefined, input: DecisionInput) {
  if (DATA_SOURCE !== "supabase" || !before) return;
  decideInvoiceAction(input)
    .then((res) => {
      if (res.ok) return replaceBill(res.bill, input.invoiceId);
      replaceBill(before);
      toast(`Not saved. ${res.code === "invalid" || res.code === "forbidden" ? res.message : FAILURE[res.code]}`);
    })
    .catch(() => {
      replaceBill(before);
      toast(`Not saved. ${FAILURE.error}`);
    });
}

const current = (id: string) => billsStore.getState().find((b) => b.id === id);

export function approveInvoice(id: string, actor: string, via?: string): ApproveOutcome | null {
  const before = current(id);
  const outcome = approveBill(id, actor, via);
  persist(before, { invoiceId: id, decision: "approved", via });
  return outcome;
}

export function sendBackInvoice(id: string, actor: string, note: string) {
  const before = current(id);
  sendBackBill(id, actor, note);
  persist(before, { invoiceId: id, decision: "sent_back", note });
}

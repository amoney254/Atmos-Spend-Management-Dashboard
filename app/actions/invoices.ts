"use server";

import { DATA_SOURCE } from "@/lib/env";
import { getRepositories } from "@/lib/server/repositories";
import type { DecisionInput, DecisionResult } from "@/lib/repositories/types";

/**
 * Approve or send back an invoice as the signed-in member. Server Functions
 * are public POST endpoints, so the input is validated here and the
 * repository re-checks identity (requireViewer) and the database re-checks
 * everything else (spend.decide_invoice: scope, role, MFA, turn, limit).
 */
export async function decideInvoiceAction(input: DecisionInput): Promise<DecisionResult> {
  if (DATA_SOURCE !== "supabase") return { ok: false, code: "invalid", message: "Decisions are only saved when NEXT_PUBLIC_DATA_SOURCE=supabase." };
  if (!input || typeof input.invoiceId !== "string" || !input.invoiceId || input.invoiceId.length > 64) return { ok: false, code: "invalid", message: "invalid invoice id" };
  if (input.decision !== "approved" && input.decision !== "sent_back") return { ok: false, code: "invalid", message: "invalid decision" };
  const note = typeof input.note === "string" ? input.note.slice(0, 2000) : undefined;
  const via = typeof input.via === "string" ? input.via.slice(0, 64) : undefined;
  const repos = await getRepositories();
  try {
    return await repos.approvals.decide({ invoiceId: input.invoiceId, decision: input.decision, note, via });
  } catch (e) {
    console.error("decideInvoiceAction", e);
    return { ok: false, code: "error", message: "Couldn't save the decision. Try again." };
  }
}

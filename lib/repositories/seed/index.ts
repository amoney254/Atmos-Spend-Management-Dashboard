// In-memory repositories over lib/seed. Each instance owns a copy of the
// seed, so writes stay local to it (the browser's lib/stores remain the
// source of truth for the UI in seed mode).

import type { Bill, User } from "@/lib/types";
import { BILLS } from "@/lib/seed/bills";
import { USERS, CURRENT_USER_ID } from "@/lib/seed/users";
import { PROPERTIES } from "@/lib/seed/properties";
import { DEMO_COMPANY } from "@/lib/db/seed-company";
import { roleRequiresMfa } from "@/lib/auth/policy";
import type { DecisionInput, DecisionResult, Repositories } from "../types";

export type SeedRepositoryOptions = {
  /** UI user id acting on decisions. Defaults to the demo's signed-in user. */
  actorId?: string;
  /** Whether the actor has passed MFA. The demo has no MFA, so this defaults to true. */
  mfaVerified?: boolean;
  bills?: Bill[];
  users?: User[];
};

const APPROVING_ROLES = new Set<User["role"]>(["Admin", "CFO", "Regional Controller", "AP Manager", "General Manager"]);

export function createSeedRepositories(opts: SeedRepositoryOptions = {}): Repositories {
  const bills: Bill[] = structuredClone(opts.bills ?? BILLS);
  const users: User[] = structuredClone(opts.users ?? USERS);
  const actorId = opts.actorId ?? CURRENT_USER_ID;
  const mfaVerified = opts.mfaVerified ?? true;

  function canSee(user: User, bill: Bill): boolean {
    if (user.scope === "all") return true;
    const codes = new Set(user.scope);
    return (!!bill.propertyCode && codes.has(bill.propertyCode)) || (bill.allocation?.splits ?? []).some((s) => codes.has(s.propertyCode));
  }

  function decide(input: DecisionInput): DecisionResult {
    const actor = users.find((u) => u.id === actorId && u.status === "active");
    const idx = bills.findIndex((b) => b.id === input.invoiceId);
    if (!actor || idx === -1 || !canSee(actor, bills[idx])) return { ok: false, code: "not_found", message: "invoice not found" };
    const bill = bills[idx];
    if (!APPROVING_ROLES.has(actor.role)) return { ok: false, code: "forbidden", message: "your role cannot approve invoices" };
    if (roleRequiresMfa(actor.role) && !mfaVerified) return { ok: false, code: "mfa_required", message: "mfa_required" };
    if (bill.status !== "needs-approval") return { ok: false, code: "invalid", message: `invoice is not waiting for approval (status ${bill.status})` };
    const step = bill.approvals.findIndex((s) => s.status !== "approved");
    if (step === -1 || bill.approvals[step].userId !== actor.id) return { ok: false, code: "forbidden", message: "this invoice is not waiting on you" };
    if (input.decision === "approved" && actor.approvalLimit !== null && bill.total > actor.approvalLimit) return { ok: false, code: "forbidden", message: "invoice total is over your approval limit" };
    if (input.decision === "sent_back" && !input.note?.trim()) return { ok: false, code: "invalid", message: "a note is required to send an invoice back" };

    const at = new Date().toISOString();
    let next: Bill;
    if (input.decision === "approved") {
      const approvals = bill.approvals.map((s, i) => (i === step ? { ...s, status: "approved" as const, at } : i === step + 1 ? { ...s, status: "pending" as const } : s));
      const last = step === bill.approvals.length - 1;
      next = { ...bill, approvals, status: last ? "scheduled" : "needs-approval", history: [{ actor: actor.id, action: input.via ? `Approved from ${input.via}` : "Approved", timestamp: at }, ...bill.history] };
    } else {
      next = {
        ...bill,
        status: "sent-back",
        approvals: bill.approvals.map((s) => (s.status === "approved" ? s : { ...s, status: "waiting" as const })),
        notes: [input.note!.trim(), ...bill.notes],
        history: [{ actor: actor.id, action: "Sent back", timestamp: at, detail: input.note!.trim() }, ...bill.history],
      };
    }
    bills[idx] = next;
    return { ok: true, bill: next };
  }

  return {
    source: "seed",
    org: {
      getCompany: async () => ({ id: DEMO_COMPANY.slug, name: DEMO_COMPANY.name }),
      listProperties: async () => structuredClone(PROPERTIES),
      listMembers: async () => structuredClone(users),
    },
    invoices: {
      list: async () => structuredClone(bills),
      get: async (id) => structuredClone(bills.find((b) => b.id === id) ?? null),
    },
    approvals: {
      decide: async (input) => decide(input),
    },
  };
}

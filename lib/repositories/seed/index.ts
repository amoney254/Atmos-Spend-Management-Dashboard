// In-memory repositories over lib/seed. Each instance owns a copy of the
// seed, so writes stay local to it (the browser's lib/stores remain the
// source of truth for the UI in seed mode).

import { APPROVING_ROLES, approvalAmountAllowed, routeBillApprovals } from "@/lib/logic/approval-rules";
import type { Bill, User } from "@/lib/types";
import { BILLS } from "@/lib/seed/bills";
import { USERS, CURRENT_USER_ID } from "@/lib/seed/users";
import { PROPERTIES } from "@/lib/seed/properties";
import { DEMO_COMPANY } from "@/lib/db/seed-company";
import { roleRequiresMfa } from "@/lib/auth/policy";
import { CARDS, CARD_STATEMENTS, CARD_TRANSACTIONS } from "@/lib/seed/card";
import { EXPENSES, EXPENSE_POLICIES, RECEIPTS, REIMBURSEMENT_BATCHES } from "@/lib/seed/expenses";
import type { DecisionInput, DecisionResult, Repositories } from "../types";
import { createSeedMemberAdmin } from "./members";
import { createSeedCards, type SeedCardData } from "./cards";
import { createSeedExpenses, type SeedExpenseData } from "./expenses";

export type SeedRepositoryOptions = {
  /** UI user id acting on decisions. Defaults to the demo's signed-in user. */
  actorId?: string;
  /** Whether the actor has passed MFA. The demo has no MFA, so this defaults to true. */
  mfaVerified?: boolean;
  bills?: Bill[];
  users?: User[];
  card?: Partial<SeedCardData>;
  expense?: Partial<SeedExpenseData>;
};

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
    let bill = bills[idx];
    if (!APPROVING_ROLES.has(actor.role)) return { ok: false, code: "forbidden", message: "your role cannot approve invoices" };
    if (roleRequiresMfa(actor.role) && !mfaVerified) return { ok: false, code: "mfa_required", message: "mfa_required" };
    if (bill.status !== "needs-approval") return { ok: false, code: "invalid", message: `invoice is not waiting for approval (status ${bill.status})` };
    if (bill.createdBy === actor.id) return { ok: false, code: "forbidden", message: "you can't approve an invoice you created" };
    if (bill.approvals.some((s) => s.userId === actor.id && s.status === "approved")) return { ok: false, code: "forbidden", message: "you already approved this invoice" };
    if (input.decision === "approved" && !approvalAmountAllowed(bill.total, actor.approvalLimit)) return { ok: false, code: "forbidden", message: "invoice total is over your approval limit" };
    bill = routeBillApprovals(bill, users);
    const step = bill.approvals.findIndex((s) => s.status === "pending");
    if (step === -1 || bill.approvals[step].userId !== actor.id) return { ok: false, code: "forbidden", message: "this invoice is not waiting on you" };
    if (input.decision === "sent_back" && !input.note?.trim()) return { ok: false, code: "invalid", message: "a note is required to send an invoice back" };

    const at = new Date().toISOString();
    let next: Bill;
    if (input.decision === "approved") {
      const approvals = bill.approvals.map((s, i) => (i === step ? { ...s, status: "approved" as const, at } : s));
      const routed = routeBillApprovals({ ...bill, approvals }, users);
      const last = !routed.approvals.some((s) => s.status === "pending") && !routed.approvalRoutingIssue;
      next = { ...routed, status: last ? "scheduled" : "needs-approval", history: [{ actor: actor.id, action: input.via ? `Approved from ${input.via}` : "Approved", timestamp: at }, ...routed.history] };
    } else {
      next = {
        ...bill,
        status: "sent-back",
        approvals: bill.approvals.map((s) => ((s.status === "approved" || s.status === "skipped") ? s : { ...s, status: "waiting" as const })),
        notes: [input.note!.trim(), ...bill.notes],
        history: [{ actor: actor.id, action: "Sent back", timestamp: at, detail: input.note!.trim() }, ...bill.history],
      };
    }
    bills[idx] = next;
    return { ok: true, bill: next };
  }

  const actor = () => users.find((u) => u.id === actorId && u.status === "active");
  // The big arrays are copied lazily, so callers that only need invoices don't pay for 9k card charges.
  let cardData: SeedCardData | null = null;
  let expenseData: SeedExpenseData | null = null;
  const card = () =>
    (cardData ??= { cards: structuredClone(opts.card?.cards ?? CARDS), transactions: structuredClone(opts.card?.transactions ?? CARD_TRANSACTIONS), statements: structuredClone(opts.card?.statements ?? CARD_STATEMENTS) });
  const expense = () =>
    (expenseData ??= {
      expenses: structuredClone(opts.expense?.expenses ?? EXPENSES),
      receipts: structuredClone(opts.expense?.receipts ?? RECEIPTS),
      policies: structuredClone(opts.expense?.policies ?? EXPENSE_POLICIES),
      batches: structuredClone(opts.expense?.batches ?? REIMBURSEMENT_BATCHES),
    });
  let cards: ReturnType<typeof createSeedCards> | null = null;
  let expenses: ReturnType<typeof createSeedExpenses> | null = null;
  const lazyCards = () => (cards ??= createSeedCards(card(), actor, mfaVerified));
  const lazyExpenses = () => (expenses ??= createSeedExpenses(expense(), actor, mfaVerified));

  return {
    source: "seed",
    companyId: DEMO_COMPANY.slug,
    members: createSeedMemberAdmin(users, actor),
    cards: {
      listCards: () => lazyCards().listCards(),
      listTransactions: () => lazyCards().listTransactions(),
      listStatements: () => lazyCards().listStatements(),
      listCashback: () => lazyCards().listCashback(),
      setStatus: (...a) => lazyCards().setStatus(...a),
      setLimits: (...a) => lazyCards().setLimits(...a),
      requestCard: (...a) => lazyCards().requestCard(...a),
    },
    expenses: {
      listExpenses: () => lazyExpenses().listExpenses(),
      listReceipts: () => lazyExpenses().listReceipts(),
      listPolicies: () => lazyExpenses().listPolicies(),
      listReimbursementBatches: () => lazyExpenses().listReimbursementBatches(),
      decide: (...a) => lazyExpenses().decide(...a),
      attachReceipt: (...a) => lazyExpenses().attachReceipt(...a),
      matchReceipt: (...a) => lazyExpenses().matchReceipt(...a),
      savePolicy: (...a) => lazyExpenses().savePolicy(...a),
    },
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

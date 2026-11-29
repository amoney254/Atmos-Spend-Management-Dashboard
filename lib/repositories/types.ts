// Repository interfaces: the screens' and Server Functions' view of the data,
// independent of where it lives. Two implementations:
//   seed      in-memory, from lib/seed (default; no database needed)
//   supabase  Postgres via PostgREST, as the signed-in user under RLS
// Selected by NEXT_PUBLIC_DATA_SOURCE (see lib/repositories/index.ts).
//
// Phase 1: Org (company, properties, members), Invoices and Approvals.
// Phase 2: member admin (invite, access, deactivate), Card (cards,
// transactions, statements, cash back, card actions) and Expenses (expenses,
// receipts, reimbursements, policies). Accounting, Credit and Payments still
// read lib/stores.

import type { AtmosCard, Bill, CardStatement, CardTransaction, Expense, ExpensePolicy, Property, ReceiptInboxItem, ReimbursementBatch, Role, User } from "@/lib/types";
import type { CashbackEntry } from "@/lib/db/card-mappers";
import type { DataSourceKind } from "@/lib/env";

export type Company = { id: string; name: string };

export interface OrgRepository {
  getCompany(): Promise<Company>;
  listProperties(): Promise<Property[]>;
  listMembers(): Promise<User[]>;
}

export interface InvoiceRepository {
  list(): Promise<Bill[]>;
  /** By UI id: the seed key ("B-1001") or the row id. */
  get(id: string): Promise<Bill | null>;
}

export type DecisionInput = { invoiceId: string; decision: "approved" | "sent_back"; note?: string; via?: string };

export type DecisionErrorCode = "mfa_required" | "forbidden" | "not_found" | "invalid" | "error";

export type DecisionResult = { ok: true; bill: Bill } | { ok: false; code: DecisionErrorCode; message: string };

export interface ApprovalRepository {
  /** Approve or send back as the current actor. Writes an approval row and an audit entry. */
  decide(input: DecisionInput): Promise<DecisionResult>;
}

// --- Results of writes ---------------------------------------------------------

export type ActionErrorCode = DecisionErrorCode | "conflict";

export type ActionResult<T = null> = { ok: true; value: T } | { ok: false; code: ActionErrorCode; message: string };

// --- Members (invite-only sign-up) -----------------------------------------------

export type InviteInput = { email: string; name: string; role: Role; title: string; scope: User["scope"]; approvalLimit: number | null };
export type AccessInput = { role: Role; title: string; scope: User["scope"]; approvalLimit: number | null };

export interface MemberAdminRepository {
  /** Adds a pending ("invited") member and an audit entry. Their first sign-in with that email links them. */
  invite(input: InviteInput): Promise<ActionResult<{ memberId: string; user: User }>>;
  /** Role, title, property scope and approval limit. Audited; nobody changes their own access. */
  updateAccess(memberId: string, input: AccessInput): Promise<ActionResult>;
  /** Deactivate or reactivate (back to "invited" if they never signed in). Audited. */
  setStatus(memberId: string, status: "active" | "deactivated"): Promise<ActionResult<{ status: User["status"] }>>;
}

// --- Card ------------------------------------------------------------------------

export type CardRequestInput = Pick<AtmosCard, "cardholderId" | "type" | "monthlyLimit" | "allowedCategories" | "propertyCode" | "nickname"> &
  Partial<Pick<AtmosCard, "merchantLock" | "perChargeCap" | "frequency" | "expiry" | "allocation" | "glAccount" | "expectedNextCharge">>;

export type CardLimitsInput = { monthlyLimit?: number; perChargeCap?: number };

export interface CardRepository {
  listCards(): Promise<AtmosCard[]>;
  /** Latest row of each issuer chain (clears/reversals supersede earlier rows). */
  listTransactions(): Promise<CardTransaction[]>;
  listStatements(): Promise<CardStatement[]>;
  listCashback(): Promise<CashbackEntry[]>;
  /** Freeze, unfreeze or close. Writes a card event and an audit entry. */
  setStatus(cardId: string, status: "active" | "frozen" | "closed", reason?: string): Promise<ActionResult<AtmosCard>>;
  setLimits(cardId: string, input: CardLimitsInput): Promise<ActionResult<AtmosCard>>;
  /** Asks for a new card. The issuer creates it later; nothing card-number-like is stored. */
  requestCard(input: CardRequestInput): Promise<ActionResult<{ requestId: string }>>;
}

// --- Expenses --------------------------------------------------------------------

export type StoredFile = { storageKey: string; fileName: string; contentType: string | null };

export interface ExpenseRepository {
  listExpenses(): Promise<Expense[]>;
  /** The receipts inbox (uploads not tied to an expense), with their latest match. */
  listReceipts(): Promise<ReceiptInboxItem[]>;
  listPolicies(): Promise<ExpensePolicy[]>;
  listReimbursementBatches(): Promise<ReimbursementBatch[]>;
  decide(expenseId: string, decision: "approved" | "rejected"): Promise<ActionResult<Expense>>;
  /** Records a receipt file already put in storage against an expense. */
  attachReceipt(expenseId: string, file: StoredFile): Promise<ActionResult<{ receiptId: string }>>;
  matchReceipt(receiptId: string, transactionId: string | null): Promise<ActionResult>;
  savePolicy(policy: ExpensePolicy): Promise<ActionResult<ExpensePolicy>>;
}

export type Repositories = {
  source: DataSourceKind;
  /** Company id used in storage keys (row id in supabase, the demo slug in seed). */
  companyId: string;
  org: OrgRepository;
  members: MemberAdminRepository;
  invoices: InvoiceRepository;
  approvals: ApprovalRepository;
  cards: CardRepository;
  expenses: ExpenseRepository;
};

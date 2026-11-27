// Repository interfaces: the screens' and Server Functions' view of the data,
// independent of where it lives. Two implementations:
//   seed      in-memory, from lib/seed (default; no database needed)
//   supabase  Postgres via PostgREST, as the signed-in user under RLS
// Selected by NEXT_PUBLIC_DATA_SOURCE (see lib/repositories/index.ts).
//
// Phase 1 covers Org (company, properties, members), Invoices and Approvals.
// Card, Expenses, Accounting, Credit and Payments still read lib/stores.

import type { Bill, Property, User } from "@/lib/types";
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

export type Repositories = {
  source: DataSourceKind;
  org: OrgRepository;
  invoices: InvoiceRepository;
  approvals: ApprovalRepository;
};

// Database types for the `spend` schema (supabase/migrations).
//
// Hand-written in the same shape `supabase gen types typescript` produces, so
// it can be replaced by generated output later without touching callers:
//   npm run db:types   (writes lib/db/types.generated.ts from the local stack; diff, then replace)
// Keep this file in sync with the migrations until then.
//
// Money columns end in _cents and are integers (Postgres bigint). PostgREST
// returns bigint as a JSON number; amounts stay well below 2^53 cents.

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type Uuid = string;
type Timestamp = string; // ISO 8601 with offset
type DateStr = string; // YYYY-MM-DD

/** Insert shape: `Req` keys are required, the rest have DB defaults. */
type Ins<R, Req extends keyof R> = Pick<R, Req> & Partial<Omit<R, Req>>;
type Table<R, Req extends keyof R> = { Row: R; Insert: Ins<R, Req>; Update: Partial<R>; Relationships: [] };

export type MemberRole = "admin" | "cfo" | "regional_controller" | "ap_manager" | "ap_clerk" | "general_manager" | "department_head" | "viewer";
export type MemberStatus = "active" | "invited" | "deactivated";
export type UsaliDepartment = "rooms" | "fnb" | "ag" | "sm" | "utilities" | "its" | "pom" | "nonop" | "capex";
export type CardType = "physical" | "virtual_recurring" | "virtual_single_use";
export type CardStatus = "active" | "frozen" | "closed" | "locked";
export type CardTxnStatus = "pending" | "cleared" | "declined" | "reversed";
export type VendorStatus = "active" | "inactive" | "pending_approval";
export type InvoiceStatus = "draft" | "needs_approval" | "scheduled" | "processing" | "paid" | "sent_back" | "failed" | "void";
export type PaymentMethodDb = "ach" | "wire" | "check" | "flexpay";
export type ApprovalDecision = "approved" | "sent_back";
export type PaymentStatus = "scheduled" | "processing" | "sent" | "settled" | "failed" | "returned" | "cancelled";

export type CompanyRow = { id: Uuid; name: string; slug: string; created_at: Timestamp; updated_at: Timestamp };

export type RoleRow = {
  company_id: Uuid;
  role: MemberRole;
  label: string;
  can_approve: boolean;
  can_pay: boolean;
  can_create_invoices: boolean;
  can_manage_settings: boolean;
  requires_mfa: boolean;
  updated_at: Timestamp;
};

export type MemberRow = {
  id: Uuid;
  company_id: Uuid;
  user_id: Uuid | null;
  seed_key: string | null;
  name: string;
  email: string;
  role: MemberRole;
  title: string;
  all_properties: boolean;
  approval_limit_cents: number | null;
  status: MemberStatus;
  /** false = on file only (cardholder / employee), no sign-in until invited. */
  app_access: boolean;
  last_active_at: Timestamp | null;
  created_at: Timestamp;
  updated_at: Timestamp;
};

export type PropertyRow = {
  id: Uuid;
  company_id: Uuid;
  code: string;
  name: string;
  short_name: string;
  city: string;
  state: string;
  region: string;
  brand: string;
  rooms: number;
  gm_member_id: Uuid | null;
  outlets: Json;
  details: Json;
  created_at: Timestamp;
  updated_at: Timestamp;
};

export type MemberPropertyRow = { company_id: Uuid; member_id: Uuid; property_id: Uuid; created_at: Timestamp };
export type DepartmentRow = { company_id: Uuid; code: UsaliDepartment; name: string };

export type AuditLogRow = {
  id: number;
  company_id: Uuid;
  actor_user_id: Uuid | null;
  actor_member_id: Uuid | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  detail: Json;
  at: Timestamp;
};

export type CardRow = {
  id: Uuid;
  company_id: Uuid;
  seed_key: string | null;
  property_id: Uuid | null;
  cardholder_member_id: Uuid | null;
  type: CardType;
  nickname: string;
  last4: string;
  issuer_card_token: string | null;
  monthly_limit_cents: number;
  per_charge_cap_cents: number | null;
  allowed_categories: string[];
  default_gl_account_code: string | null;
  status: CardStatus;
  issued_on: DateStr;
  expiry: string | null;
  details: Json;
  created_at: Timestamp;
  updated_at: Timestamp;
};

export type CardTransactionRow = {
  id: Uuid;
  company_id: Uuid;
  seed_key: string | null;
  card_id: Uuid;
  property_id: Uuid | null;
  allocated_property_ids: Uuid[];
  issuer_txn_id: string | null;
  supersedes_id: Uuid | null;
  merchant: string;
  mcc: string;
  category: string;
  department: UsaliDepartment;
  gl_account_code: string | null;
  amount_cents: number;
  occurred_at: Timestamp;
  status: CardTxnStatus;
  decline_reason: string | null;
  cashback_rate_bps: number;
  cashback_cents: number;
  memo: string | null;
  details: Json;
  created_at: Timestamp;
};

export type StatementRow = {
  id: Uuid;
  company_id: Uuid;
  seed_key: string | null;
  period_start: DateStr;
  period_end: DateStr;
  due_date: DateStr;
  balance_cents: number;
  cashback_cents: number;
  closed_at: Timestamp;
  supersedes_id: Uuid | null;
};

export type CashbackRow = {
  id: Uuid;
  company_id: Uuid;
  kind: "earned" | "redeemed" | "adjustment";
  card_transaction_id: Uuid | null;
  statement_id: Uuid | null;
  rate_bps: number | null;
  amount_cents: number;
  entry_date: DateStr;
  note: string | null;
  created_at: Timestamp;
};

export type VendorRow = {
  id: Uuid;
  company_id: Uuid;
  seed_key: string | null;
  name: string;
  initials: string;
  category: UsaliDepartment;
  city: string;
  state: string;
  status: VendorStatus;
  net_terms: string;
  default_method: PaymentMethodDb;
  bank_name: string | null;
  routing_last4: string | null;
  account_last4: string | null;
  payments_partner_recipient_id: string | null;
  bank_verified_at: Timestamp | null;
  w9_status: "on-file" | "missing" | "expired";
  details: Json;
  created_at: Timestamp;
  updated_at: Timestamp;
};

export type InvoiceRow = {
  id: Uuid;
  company_id: Uuid;
  seed_key: string | null;
  vendor_id: Uuid | null;
  invoice_number: string;
  po_number: string | null;
  property_id: Uuid | null;
  allocated_property_ids: Uuid[];
  allocation: Json | null;
  department: UsaliDepartment;
  gl_account_code: string;
  description: string;
  currency: string;
  subtotal_cents: number;
  tax_cents: number;
  total_cents: number;
  received_via: "email" | "upload" | "recurring" | "vendor-portal";
  received_at: Timestamp;
  invoice_date: DateStr;
  due_date: DateStr;
  net_terms: string;
  period: string;
  status: InvoiceStatus;
  payment_method: PaymentMethodDb;
  payment_rail: string | null;
  flexpay_term_days: 30 | 60 | null;
  pay_date: DateStr | null;
  approval_chain: Uuid[];
  approval_round: number;
  flags: string[];
  details: Json;
  created_by: Uuid | null;
  created_at: Timestamp;
  updated_at: Timestamp;
};

export type InvoiceLineItemRow = {
  id: Uuid;
  company_id: Uuid;
  invoice_id: Uuid;
  position: number;
  description: string;
  quantity: number;
  unit: string;
  unit_price_cents: number;
  amount_cents: number;
  created_at: Timestamp;
};

export type ApprovalRuleRow = {
  id: Uuid;
  company_id: Uuid;
  seed_key: string | null;
  name: string;
  position: number;
  condition_groups: Json;
  steps: Json;
  active: boolean;
  created_at: Timestamp;
  updated_at: Timestamp;
};

export type ApprovalRow = {
  id: Uuid;
  company_id: Uuid;
  invoice_id: Uuid;
  round: number;
  step_index: number;
  approver_member_id: Uuid;
  approver_role: MemberRole;
  decision: ApprovalDecision | "skipped";
  note: string | null;
  via: string | null;
  decided_at: Timestamp;
};

export type PaymentRow = {
  id: Uuid;
  company_id: Uuid;
  seed_key: string | null;
  kind: "invoice" | "card_statement" | "flexpay_disbursement" | "flexpay_repayment" | "reimbursement";
  invoice_id: Uuid | null;
  statement_id: Uuid | null;
  property_id: Uuid | null;
  method: PaymentMethodDb;
  rail: string | null;
  direction: "in" | "out";
  amount_cents: number;
  fee_cents: number;
  scheduled_for: DateStr;
  from_account_ref: string | null;
  partner_payment_id: string | null;
  supersedes_id: Uuid | null;
  created_by: Uuid | null;
  created_at: Timestamp;
};

export type PaymentEventRow = {
  id: Uuid;
  company_id: Uuid;
  payment_id: Uuid;
  status: PaymentStatus;
  trace_number: string | null;
  return_code: string | null;
  occurred_at: Timestamp;
  note: string | null;
};

export type PolicyRow = {
  id: Uuid;
  company_id: Uuid;
  category: string;
  limit_cents: number;
  receipt_threshold_cents: number;
  allowed: boolean;
  created_at: Timestamp;
  updated_at: Timestamp;
};

export type ExpenseRow = {
  id: Uuid;
  company_id: Uuid;
  seed_key: string | null;
  member_id: Uuid;
  property_id: Uuid;
  merchant: string;
  amount_cents: number;
  expense_date: DateStr;
  category: string;
  source: "card" | "out-of-pocket";
  card_transaction_id: Uuid | null;
  policy_status: "within-policy" | "over-limit" | "missing-receipt" | "category-not-allowed";
  memo: string;
  approval_status: "submitted" | "approved" | "rejected";
  details: Json;
  created_at: Timestamp;
  updated_at: Timestamp;
};

export type ReceiptRow = {
  id: Uuid;
  company_id: Uuid;
  seed_key: string | null;
  property_id: Uuid | null;
  storage_key: string;
  file_name: string;
  content_type: string | null;
  uploaded_by: Uuid | null;
  merchant: string | null;
  amount_cents: number | null;
  receipt_date: DateStr | null;
  expense_id: Uuid | null;
  card_transaction_id: Uuid | null;
  uploaded_at: Timestamp;
};

export type ReimbursementRow = {
  id: Uuid;
  company_id: Uuid;
  member_id: Uuid;
  expense_id: Uuid | null;
  batch_ref: string | null;
  amount_cents: number;
  ach_date: DateStr;
  payment_id: Uuid | null;
  supersedes_id: Uuid | null;
  details: Json;
  created_at: Timestamp;
};

export type CardEventRow = {
  id: Uuid;
  company_id: Uuid;
  card_id: Uuid;
  kind: "frozen" | "unfrozen" | "closed" | "limit_changed";
  detail: Json;
  actor_member_id: Uuid | null;
  at: Timestamp;
};

export type CardRequestRow = {
  id: Uuid;
  company_id: Uuid;
  requested_by: Uuid;
  cardholder_member_id: Uuid;
  property_id: Uuid | null;
  type: CardType;
  nickname: string;
  monthly_limit_cents: number;
  per_charge_cap_cents: number | null;
  allowed_categories: string[];
  default_gl_account_code: string | null;
  expiry: string | null;
  details: Json;
  status: "requested" | "issued" | "declined" | "cancelled";
  card_id: Uuid | null;
  created_at: Timestamp;
  updated_at: Timestamp;
};

export type ReceiptMatchRow = {
  id: Uuid;
  company_id: Uuid;
  receipt_id: Uuid;
  card_transaction_id: Uuid | null;
  matched_by: Uuid | null;
  at: Timestamp;
};

export type GlAccountRow = {
  id: Uuid;
  company_id: Uuid;
  code: string;
  name: string;
  type: "asset" | "liability" | "expense" | "income";
  department: UsaliDepartment | null;
  active: boolean;
  required_dimensions: string[];
  sage_record_no: string | null;
  synced_at: Timestamp | null;
  created_at: Timestamp;
  updated_at: Timestamp;
};

export type UsaliMappingRow = {
  id: Uuid;
  company_id: Uuid;
  mcc: string | null;
  merchant_pattern: string | null;
  department: UsaliDepartment;
  gl_account_code: string;
  priority: number;
  created_at: Timestamp;
  updated_at: Timestamp;
};

export type JournalLineRow = {
  id: Uuid;
  company_id: Uuid;
  seed_key: string | null;
  entry_date: DateStr;
  source: string;
  reference: string;
  debit_account_code: string;
  credit_account_code: string;
  amount_cents: number;
  property_id: Uuid | null;
  invoice_id: Uuid | null;
  payment_id: Uuid | null;
  card_transaction_id: Uuid | null;
  reverses_id: Uuid | null;
  sage_document: string | null;
  posted_at: Timestamp | null;
  created_at: Timestamp;
};

export type SyncLogRow = {
  id: Uuid;
  company_id: Uuid;
  connection: string;
  started_at: Timestamp;
  duration_ms: number;
  records: number;
  result: "success" | "partial" | "failed";
  note: string | null;
};

export type FlexpayAdvanceRow = {
  id: Uuid;
  company_id: Uuid;
  seed_key: string | null;
  invoice_id: Uuid;
  property_id: Uuid | null;
  term_days: 30 | 60;
  rate_bps: number;
  amount_cents: number;
  fee_cents: number;
  total_repay_cents: number;
  vendor_paid_on: DateStr;
  repay_on: DateStr;
  approved_by: Uuid | null;
  approved_at: Timestamp;
  supersedes_id: Uuid | null;
};

export type MembershipRow = {
  member_id: Uuid;
  company_id: Uuid;
  company_name: string;
  seed_key: string | null;
  name: string;
  email: string;
  role: MemberRole;
  title: string;
  all_properties: boolean;
  property_codes: string[];
  approval_limit_cents: number | null;
  requires_mfa: boolean;
};

export type DecideInvoiceResult = { invoice_id: Uuid; status: InvoiceStatus; step: number; next_approver_member_id: Uuid | null };

export type Database = {
  __InternalSupabase: { PostgrestVersion: "12" };
  spend: {
    Tables: {
      import_policies: Table<{ company_id: string; version: string; threshold_cents: number; currency: string; approved_by: string; approved_at: string }, "company_id">;
      import_transactions: Table<{ id: string; company_id: string; source: string; source_id: string; posted_on: string; merchant: string; amount_cents: number; currency: string; category: string; review_state: string; policy_version: string; policy_reason: string; imported_by: string; imported_at: string }, "company_id" | "source" | "source_id" | "posted_on" | "merchant" | "amount_cents" | "currency" | "category">;
      companies: Table<CompanyRow, "name" | "slug">;
      roles: Table<RoleRow, "company_id" | "role" | "label">;
      members: Table<MemberRow, "company_id" | "name" | "email" | "role">;
      properties: Table<PropertyRow, "company_id" | "code" | "name" | "short_name" | "city" | "state" | "region" | "brand" | "rooms">;
      member_properties: Table<MemberPropertyRow, "company_id" | "member_id" | "property_id">;
      departments: Table<DepartmentRow, "company_id" | "code" | "name">;
      audit_log: Table<AuditLogRow, "company_id" | "action" | "entity_type">;
      cards: Table<CardRow, "company_id" | "type" | "last4" | "monthly_limit_cents" | "issued_on">;
      card_transactions: Table<CardTransactionRow, "company_id" | "card_id" | "merchant" | "mcc" | "department" | "amount_cents" | "occurred_at" | "status">;
      statements: Table<StatementRow, "company_id" | "period_start" | "period_end" | "due_date" | "balance_cents">;
      cashback: Table<CashbackRow, "company_id" | "kind" | "amount_cents" | "entry_date">;
      card_events: Table<CardEventRow, "company_id" | "card_id" | "kind">;
      card_requests: Table<CardRequestRow, "company_id" | "requested_by" | "cardholder_member_id" | "type" | "monthly_limit_cents">;
      receipt_matches: Table<ReceiptMatchRow, "company_id" | "receipt_id">;
      vendors: Table<VendorRow, "company_id" | "name" | "category">;
      invoices: Table<InvoiceRow, "company_id" | "department" | "subtotal_cents" | "total_cents" | "invoice_date" | "due_date" | "period">;
      invoice_line_items: Table<InvoiceLineItemRow, "company_id" | "invoice_id" | "position" | "description" | "unit_price_cents" | "amount_cents">;
      approval_rules: Table<ApprovalRuleRow, "company_id" | "name">;
      approvals: Table<ApprovalRow, "company_id" | "invoice_id" | "round" | "step_index" | "approver_member_id" | "approver_role" | "decision">;
      payments: Table<PaymentRow, "company_id" | "kind" | "method" | "amount_cents" | "scheduled_for">;
      payment_events: Table<PaymentEventRow, "company_id" | "payment_id" | "status">;
      policies: Table<PolicyRow, "company_id" | "category" | "limit_cents">;
      expenses: Table<ExpenseRow, "company_id" | "member_id" | "property_id" | "merchant" | "amount_cents" | "expense_date" | "category" | "source">;
      receipts: Table<ReceiptRow, "company_id" | "storage_key" | "file_name">;
      reimbursements: Table<ReimbursementRow, "company_id" | "member_id" | "amount_cents" | "ach_date">;
      gl_accounts: Table<GlAccountRow, "company_id" | "code" | "name" | "type">;
      usali_mappings: Table<UsaliMappingRow, "company_id" | "department" | "gl_account_code">;
      journal_lines: Table<JournalLineRow, "company_id" | "entry_date" | "source" | "reference" | "debit_account_code" | "credit_account_code" | "amount_cents">;
      sync_log: Table<SyncLogRow, "company_id" | "connection" | "result">;
      flexpay_advances: Table<FlexpayAdvanceRow, "company_id" | "invoice_id" | "term_days" | "rate_bps" | "amount_cents" | "fee_cents" | "total_repay_cents" | "vendor_paid_on" | "repay_on">;
    };
    Views: { [_ in never]: never };
    Functions: {
      import_synthetic_csv: { Args: { p_company: string; p_rows: Json }; Returns: number };
      my_memberships: { Args: Record<string, never>; Returns: MembershipRow[] };
      claim_invites: { Args: Record<string, never>; Returns: number };
      decide_invoice: { Args: { p_invoice_id: Uuid; p_decision: ApprovalDecision; p_note?: string | null; p_via?: string | null }; Returns: Json };
      mfa_verified: { Args: Record<string, never>; Returns: boolean };
      invite_member: {
        Args: { p_company: Uuid; p_email: string; p_name: string; p_role: MemberRole; p_title: string; p_all_properties: boolean; p_property_codes: string[]; p_approval_limit_cents: number | null };
        Returns: Uuid;
      };
      update_member_access: {
        Args: { p_member: Uuid; p_role: MemberRole; p_title: string; p_all_properties: boolean; p_property_codes: string[]; p_approval_limit_cents: number | null };
        Returns: undefined;
      };
      set_member_status: { Args: { p_member: Uuid; p_status: MemberStatus }; Returns: MemberStatus };
      set_card_status: { Args: { p_card: Uuid; p_status: CardStatus; p_reason?: string | null }; Returns: CardStatus };
      set_card_limit: { Args: { p_card: Uuid; p_monthly_limit_cents: number | null; p_per_charge_cap_cents?: number | null }; Returns: undefined };
      request_card: {
        Args: {
          p_company: Uuid;
          p_cardholder: Uuid;
          p_type: CardType;
          p_property_code: string | null;
          p_nickname: string;
          p_monthly_limit_cents: number;
          p_per_charge_cap_cents: number | null;
          p_allowed_categories: string[];
          p_default_gl_account_code: string | null;
          p_expiry: string | null;
          p_details: Json;
        };
        Returns: Uuid;
      };
      decide_expense: { Args: { p_expense: Uuid; p_decision: "approved" | "rejected" }; Returns: string };
      attach_expense_receipt: { Args: { p_expense: Uuid; p_storage_key: string; p_file_name: string; p_content_type: string | null }; Returns: Uuid };
      match_receipt: { Args: { p_receipt: Uuid; p_card_transaction: Uuid | null }; Returns: undefined };
    };
    Enums: {
      member_role: MemberRole;
      member_status: MemberStatus;
      usali_department: UsaliDepartment;
      card_type: CardType;
      card_status: CardStatus;
      card_txn_status: CardTxnStatus;
      vendor_status: VendorStatus;
      invoice_status: InvoiceStatus;
      payment_method: PaymentMethodDb;
      approval_decision: ApprovalDecision;
      payment_status: PaymentStatus;
    };
    CompositeTypes: { [_ in never]: never };
  };
};

export type SpendSchema = Database["spend"];
export type Tables<T extends keyof SpendSchema["Tables"]> = SpendSchema["Tables"][T]["Row"];
export type TablesInsert<T extends keyof SpendSchema["Tables"]> = SpendSchema["Tables"][T]["Insert"];

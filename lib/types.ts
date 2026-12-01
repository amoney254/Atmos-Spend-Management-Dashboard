// Domain types for the Atmos Payments Dashboard. Calendar dates are
// "YYYY-MM-DD" strings (see lib/dates.ts); timestamps are ISO strings with
// an offset. All money is USD as a plain number of dollars.

import type { ISODate } from "./dates";

export type PropertyCode =
  | "NYC-MID"
  | "BOS-HBR"
  | "CHS-KNG"
  | "MIA-RBY"
  | "NSH-GUL"
  | "ORD-APT"
  | "AUS-CON"
  | "DEN-LDO"
  | "SFO-UNS"
  | "LAX-DTN"
  | "SAN-GAS"
  | "SEA-PKE";

export type Region = "Northeast" | "Southeast" | "Midwest" | "Southwest" | "West";
export type Brand = "Hotelify Grand" | "Hotelify Select" | "Hotelify Express";
/** What Atmos connects to: the accounting system, the bank, and messaging for follow-ups. */
export type DataSource = "Sage Intacct" | "Bank feeds" | "Email" | "SMS" | "Slack" | "Microsoft Teams";

/** USALI 11th edition departments, plus capex. */
export type Department = "rooms" | "fnb" | "ag" | "sm" | "utilities" | "its" | "pom" | "nonop" | "capex";

/** A restaurant or bar at a property: an accounting dimension in Sage Intacct. */
export type Outlet = { id: string; name: string };

export type Property = {
  code: PropertyCode;
  name: string;
  shortName: string;
  city: string;
  state: string;
  region: Region;
  brand: Brand;
  rooms: number;
  gmUserId: string;
  /** Occupancy for October last year, from Sage Intacct statistical accounts. */
  typicalOccupancyOctober: number;
  occupancySameMonthLastYear: number;
  /**
   * Occupancy for closed months (Jan–Sep 2026), percent, from Sage Intacct
   * statistical accounts. Atmos isn't connected to a PMS, so there is no
   * occupancy for the open month.
   */
  occupancyByMonth: Record<string, number>;
  /** Occupied room nights in the last closed month (September), from Sage Intacct statistical accounts. */
  occupiedRoomNightsClosedMonth: number;
  /** Headcount, from a Sage Intacct statistical account. Used by "split by headcount" allocations. */
  headcount: number;
  outlets: Outlet[];
  /** Budgeted cost per occupied room, MTD, per USALI department. */
  budgetCostPerOccupiedRoom: Partial<Record<Department, number>>;
};

export type Role = "Admin" | "CFO" | "Regional Controller" | "AP Manager" | "AP Clerk" | "General Manager" | "Department Head" | "Viewer";

export type User = {
  id: string;
  name: string;
  email: string;
  role: Role;
  title: string;
  /** "all" or the property codes this user can see. */
  scope: "all" | PropertyCode[];
  /** Maximum bill they can approve; null = unlimited; 0 = cannot approve positive amounts. */
  approvalLimit: number | null;
  lastActiveAt: string;
  status: "active" | "invited" | "deactivated";
};

export type GlAccountType = "asset" | "liability" | "expense" | "income";

export type SageDimension = "location" | "department";

/** A GL account pulled from Sage Intacct. Atmos never creates its own GL codes. */
export type GlAccount = {
  id: string;
  code: string;
  name: string;
  type: GlAccountType;
  department: Department | null;
  active: boolean;
  requiredDimensions: SageDimension[];
};

export type SageLocation = { id: string; name: string; active: boolean; inactivatedAt?: string };
export type SageVendor = { id: string; name: string; active: boolean };
export type SagePeriod = { id: string; name: string; status: "open" | "closed"; closedAt?: string };

export type SageData = { accounts: GlAccount[]; locations: SageLocation[]; vendors: SageVendor[]; periods: SagePeriod[] };

export type PaymentMethod = "ach" | "flexpay30" | "flexpay60";
/** The bank rail for a payment that isn't FlexPay. Every rail is a direct payment from the virtual account (method "ach"). */
export type PaymentRail = "ach-standard" | "ach-same-day" | "wire-domestic" | "wire-international" | "echeck" | "paper-check";
export type FlexPayTerm = 30 | 60;

export type NetTerms = "Due on receipt" | "Net 7" | "Net 10" | "Net 15" | "Net 30" | "Net 45" | "Net 60";

export type DocStatus = "on-file" | "missing" | "expired";

export type VendorBank = {
  bankName: string;
  routingLast4: string;
  accountLast4: string;
  verifiedAt: string;
  lastChangedAt: string;
};

export type Vendor = {
  id: string;
  name: string;
  initials: string;
  category: Department;
  city: string;
  state: string;
  status: "active" | "inactive" | "pending-approval";
  netTerms: NetTerms;
  defaultMethod: PaymentMethod;
  bank: VendorBank;
  bankHistory: { at: string; bankName: string; accountLast4: string; changedBy: string }[];
  w9: DocStatus;
  certificateOfInsurance: { status: DocStatus; expiresAt: ISODate | null };
  contract: { status: "none" } | { status: "on-file"; start: ISODate; end: ISODate; monthlyAmount: number | null };
  propertiesServed: PropertyCode[];
  contact: { name: string; email: string; phone: string };
  address: string;
  totalSpend: number;
  spendLast30Days: number;
  createdAt: string;
};

export type BillStatus = "draft" | "needs-approval" | "scheduled" | "processing" | "paid" | "sent-back" | "failed" | "void";
export type BillFlag = "possible-duplicate" | "bank-details-changed";
export type MissingItem = "missing-po" | "missing-w9" | "missing-receipt-of-goods" | "missing-coi";
export type AllocationRule = "occupied-room-nights" | "rooms" | "headcount" | "equal" | "custom";

export type AllocationSplit = { propertyCode: PropertyCode; percent: number; amount: number };
export type Allocation = { rule: AllocationRule; splits: AllocationSplit[] };

export type LineItem = { description: string; quantity: number; unit: string; unitPrice: number; amount: number };

export type FlexPayQuote = { term: FlexPayTerm; rate: number; fee: number; repayDate: ISODate; totalRepay: number };

export type BillPayment = {
  method: PaymentMethod;
  /** Bank rail when method is "ach". Missing means standard ACH. */
  rail?: PaymentRail;
  payDate: ISODate;
  vendorArrivalDate: ISODate;
  flexpay?: FlexPayQuote;
  traceNumber?: string;
  settledDate?: ISODate;
};

export type ApprovalStepStatus = "approved" | "pending" | "waiting" | "skipped";
export type ApprovalStep = { userId: string; role: Role; status: ApprovalStepStatus; reason?: "over_limit"; at?: string };

export type HistoryEntry = { actor: string; action: string; timestamp: string; detail?: string };

export type ThreeWayMatch = {
  po: { number: string; raisedBy: string; raisedAt: ISODate; amount: number } | null;
  receiving: { date: ISODate; received: number; ordered: number; unit: string } | null;
  invoiceTotal: number;
};

export type ReceivedVia = "email" | "upload" | "recurring" | "vendor-portal";

export type Bill = {
  id: string;
  vendorId: string | null;
  invoiceNumber: string;
  poNumber?: string;
  propertyCode?: PropertyCode;
  allocation?: Allocation;
  outletId?: string;
  department: Department;
  glAccount: string;
  description: string;
  lineItems: LineItem[];
  subtotal: number;
  tax: number;
  total: number;
  receivedVia: ReceivedVia;
  receivedAt: string;
  invoiceDate: ISODate;
  dueDate: ISODate;
  netTerms: NetTerms;
  period: string;
  status: BillStatus;
  payment: BillPayment;
  flags: BillFlag[];
  duplicateOf?: string;
  missingItems: MissingItem[];
  threeWayMatch: ThreeWayMatch;
  approvals: ApprovalStep[];
  approvalRoutingIssue?: "needs_rule_change";
  notes: string[];
  history: HistoryEntry[];
  attachments: { fileName: string; pages: number }[];
  createdBy: string;
  /** Work window dates for POM/capex bills. */
  workWindow?: { start: ISODate; end: ISODate };
  /** Service period for utility bills. */
  servicePeriod?: { start: ISODate; end: ISODate };
  recurringId?: string;
  /** Draft fields not captured yet (drafts only). */
  draftMissing?: DraftField[];
  /** Ledger status of the vendor payment once sent. */
  paymentStatus?: LedgerStatus;
  returnCode?: AchReturnCode;
};

export type DraftField =
  | "vendor"
  | "invoiceNumber"
  | "invoiceDate"
  | "dueDate"
  | "total"
  | "property"
  | "glAccount"
  | "subtotal"
  | "tax"
  | "lineItems"
  | "poNumber"
  | "description"
  | "netTerms"
  | "department"
  | "period"
  | "method"
  | "payDate"
  | "attachment"
  | "outlet"
  | "remitTo"
  | "vendorContact"
  | "receivedVia"
  | "currency";

export type Cadence = "weekly" | "monthly" | "quarterly" | "annual";

export type RecurringBill = {
  id: string;
  vendorId: string;
  propertyCode?: PropertyCode;
  allocationRule?: AllocationRule;
  department: Department;
  glAccount: string;
  cadence: Cadence;
  dayOfPeriod: number;
  amountType: "fixed" | "variable";
  amount: number | null;
  method: PaymentMethod;
  nextRun: ISODate;
  endDate: ISODate | null;
  active: boolean;
};

export type CardType = "physical" | "virtual-recurring" | "virtual-single-use";
export type CardFrequency = "monthly" | "annual" | "usage-based" | "one-time";
/** A property, or "GROUP" for shared costs (allocated or Group-only). */
export type PropertyOwner = PropertyCode | "GROUP";

export type AtmosCard = {
  id: string;
  last4: string;
  type: CardType;
  nickname: string;
  /** Cardholder for physical cards; for virtual cards, the owner who receives receipts and decline notices. */
  cardholderId: string;
  cardholderName: string;
  propertyCode: PropertyOwner;
  monthlyLimit: number;
  allowedCategories: string[];
  /** Single-use cards lock after their first successful charge. */
  status: "active" | "frozen" | "closed" | "locked";
  issuedAt: ISODate;
  /** "MM/YY" */
  expiry?: string;
  merchantLock?: { merchantName: string; mcc: string };
  perChargeCap?: number;
  frequency?: CardFrequency;
  expectedNextCharge?: { date: ISODate; amount: number } | null;
  /** Shared virtual cards split each charge across properties by this rule. */
  allocation?: { rule: AllocationRule };
  /** Default coding for the card's charges. */
  glAccount?: string;
};

export type CardTxnStatus = "pending" | "cleared" | "declined";

export type CardTransaction = {
  id: string;
  merchant: string;
  mcc: string;
  category: string;
  department: Department;
  glAccount: string | null;
  amount: number;
  date: ISODate;
  time: string;
  cardId: string;
  cardLast4: string;
  cardholderId: string;
  cardholderName: string;
  /** "GROUP" for charges on shared virtual cards; `allocationSplits` holds each property's share when allocated. */
  propertyCode: PropertyOwner;
  allocationSplits?: AllocationSplit[];
  /** Where the receipt came from when it wasn't uploaded. */
  receiptSource?: "vendor-email";
  cashBackRate: number;
  cashBack: number;
  status: CardTxnStatus;
  /** Why the charge was declined, as the authorization returned it. */
  declineReason?: string;
  flagged: boolean;
  flagReason?: string;
  receipt: boolean;
  memo: string | null;
  receiptRequired: boolean;
  memoRequired: boolean;
};

export type CardStatement = {
  id: string;
  periodStart: ISODate;
  periodEnd: ISODate;
  balance: number;
  cashBack: number;
  dueDate: ISODate;
  status: "paid" | "due" | "overdue";
  paidDate: ISODate | null;
};

export type ExpensePolicyStatus = "within-policy" | "over-limit" | "missing-receipt" | "category-not-allowed";

export type Expense = {
  id: string;
  employeeId: string;
  employeeName: string;
  merchant: string;
  amount: number;
  date: ISODate;
  category: string;
  propertyCode: PropertyCode;
  source: "card" | "out-of-pocket";
  cardTransactionId?: string;
  receipt: "attached" | "missing";
  policyStatus: ExpensePolicyStatus;
  reportId: string;
  memo: string;
  approvalStatus: "submitted" | "approved" | "rejected";
  reimbursement?: { status: "submitted" | "approved" | "paid"; date: ISODate | null; batchId: string | null };
};

export type FlexPayLoanStatus = "scheduled" | "active" | "repaid" | "overdue";

export type FlexPayLoan = {
  id: string;
  billId: string;
  invoiceNumber: string;
  vendorId: string;
  propertyLabel: string;
  amount: number;
  term: FlexPayTerm;
  rate: number;
  fee: number;
  approvedAt: string;
  vendorPaidDate: ISODate;
  repayDate: ISODate;
  totalRepay: number;
  status: FlexPayLoanStatus;
  repaidDate: ISODate | null;
  repaymentAccountId: string;
};

export type BankAccountPurpose = "operating" | "payroll" | "reserve";

/** One of Hotelify Group's three accounts at the bank. Balance is the sum of its virtual accounts. */
export type BankAccount = {
  id: string;
  purpose: BankAccountPurpose;
  name: string;
  last4: string;
  routingLast4: string;
  balance: number;
};

/** A virtual account the bank issues to one property (or Group) inside a bank account, with its own number and limits. */
export type VirtualAccount = {
  id: string;
  bankAccountId: string;
  purpose: BankAccountPurpose;
  propertyCode: PropertyCode | "GROUP";
  accountLast4: string;
  balance: number;
  availableBalance: number;
  /** Bank-set limits; null where the account can't pay vendors (payroll). */
  limits: { perPayment: number | null; dailyOutgoing: number | null };
  usedToday: number;
  status: "active" | "frozen";
};

export type VirtualAccountTxnKind = "card-settlement" | "reserve-funding" | "payroll-funding" | "group-funding" | "payroll-run" | "bill-payment" | "flexpay-repayment" | "card-autopay" | "reimbursement";

export type VirtualAccountTxn = {
  id: string;
  virtualAccountId: string;
  date: ISODate;
  kind: VirtualAccountTxnKind;
  description: string;
  direction: "in" | "out";
  amount: number;
  counterparty: string;
  balanceAfter: number;
  billId?: string;
  /** Both sides of a transfer share this id. */
  transferId?: string;
};

export type LedgerType = "ach-bill-payment" | "flexpay-disbursement" | "flexpay-repayment" | "card-statement-payment" | "reimbursement";
export type LedgerStatus = "scheduled" | "processing" | "sent" | "settled" | "failed" | "returned";
export type AchReturnCode = "R01" | "R02" | "R03" | "R04";

export type LedgerEntry = {
  id: string;
  type: LedgerType;
  date: ISODate;
  amount: number;
  direction: "out" | "in";
  status: LedgerStatus;
  accountId: string;
  counterparty: string;
  reference: string;
  billId?: string;
  loanId?: string;
  statementId?: string;
  batchId?: string;
  propertyLabel: string;
  traceNumber: string | null;
  returnCode?: AchReturnCode;
  fee?: number;
  vendorArrivalDate?: ISODate;
  method?: PaymentMethod;
};

export type ConnectionStatus = "connected" | "degraded" | "disconnected";

export type SyncRun = { id: string; at: string; records: number; durationSec: number; result: "success" | "partial" | "failed"; note?: string };

export type Connection = {
  id: string;
  name: DataSource;
  /** Card title when it differs from the source name ("First Harbor Bank"). */
  displayName?: string;
  /** A neutral fact under the title ("Connected by Priya Raman · Sep 3, 2026"). */
  note?: string;
  /** "Last activity" for messaging connections; "Last sync" otherwise. */
  activityLabel?: string;
  /** Messaging connections log deliveries instead of sync runs. */
  deliveries?: { id: string; at: string; event: string; recipient: string; result: "delivered" | "failed" }[];
  status: ConnectionStatus;
  lastSyncAt: string;
  lastSuccessfulSyncAt: string;
  recordsToday: number;
  coverage: string;
  properties: PropertyCode[];
  supplies: string[];
  statusNote?: string;
  runs: SyncRun[];
};

export type WorkflowCondition =
  | { kind: "amount-over"; amount: number }
  | { kind: "department-is"; department: Department }
  | { kind: "property-is"; propertyCode: PropertyCode }
  | { kind: "method-is-flexpay" }
  | { kind: "vendor-is-new" }
  | { kind: "gl-is-capex" };

export type WorkflowStep = { kind: "role"; role: Role; mode: "any" | "all" } | { kind: "users"; userIds: string[]; mode: "any" | "all" };

export type WorkflowRule = {
  id: string;
  name: string;
  /** Groups are OR-ed; conditions inside a group are AND-ed. An empty list matches every bill. */
  conditionGroups: WorkflowCondition[][];
  steps: WorkflowStep[];
  active: boolean;
};

export type VendorRequestType = "new-vendor" | "bank-details-changed" | "details-updated";

export type VendorRequest = {
  id: string;
  type: VendorRequestType;
  vendorId: string;
  requestedBy: string;
  requestedAt: string;
  changes: { field: string; current: string; requested: string }[];
  microDepositVerified: boolean;
  callbackRecorded: boolean;
  status: "pending" | "approved" | "rejected";
  /** Bank details that take effect when the request is approved. */
  requestedBank?: { bankName: string; routingLast4: string; accountLast4: string };
  decisionNote?: string;
};

export type Permission =
  | "view-bills"
  | "create-bills"
  | "approve-bills"
  | "choose-flexpay"
  | "schedule-payments"
  | "manage-vendors"
  | "approve-vendor-bank"
  | "manage-workflows"
  | "manage-users"
  | "view-credit"
  | "manage-card";

export type CardPolicy = {
  id: string;
  role: Role;
  monthlyLimit: number;
  perTransactionLimit: number;
  allowedCategories: string[];
  receiptRequiredAbove: number;
  memoRequired: boolean;
};

export type ExpensePolicy = { category: string; limit: number; receiptThreshold: number; allowed: boolean };
export type PerDiem = { city: string; lodging: number; meals: number };

export type ReimbursementBatch = {
  id: string;
  achDate: ISODate;
  status: "scheduled" | "processing" | "paid";
  expenseIds: string[];
  /** Recurring stipends paid in this batch (the first batch of each month). */
  stipends?: { stipendId: string; name: string; employeeId: string; employeeName: string; amount: number }[];
  total: number;
};

export type ReceiptInboxItem = {
  id: string;
  fileName: string;
  uploadedBy: string;
  uploadedAt: string;
  merchant: string;
  amount: number;
  date: ISODate;
  matchedTransactionId: string | null;
};

export type JournalSource =
  | "bill-approved"
  | "ach-payment"
  | "flexpay-disbursement"
  | "flexpay-fee"
  | "flexpay-repayment"
  | "card-transaction"
  | "card-statement-payment"
  | "cash-back";

export type JournalLine = {
  id: string;
  date: ISODate;
  source: JournalSource;
  reference: string;
  href: string | null;
  debit: string;
  credit: string;
  amount: number;
  propertyLabel: string;
  propertyCode: PropertyCode | null;
  status: "posted" | "pending";
  /** When the line posted to Sage Intacct, and the Sage document it created. */
  postedAt?: string;
  sageDocument?: string;
};

// Recurring spend outside BillPay: virtual card subscriptions, recurring
// charges detected on physical cards, and employee stipends.
export type RecurringSource = "virtual-card" | "physical-card" | "stipend";
export type RecurringFrequency = "weekly" | "monthly" | "quarterly" | "annual";
export type RecurringCharge = { id: string; date: ISODate; amount: number; status: "pending" | "cleared" | "declined" | "paid"; declineReason?: string; receipt: boolean };
export type RecurringHistoryEntry = { at: string; by: string; text: string };

export type RecurringItem = {
  id: string;
  source: RecurringSource;
  /** Merchant, or the stipend's name. */
  name: string;
  cardId?: string;
  cardLast4?: string;
  cardholderName?: string;
  /** Stipend recipients. */
  employeeIds?: string[];
  /** Per-person amount for stipends. */
  perPersonAmount?: number;
  /** A single property or Group; absent when the item is split by `allocation`. */
  propertyCode?: PropertyOwner;
  allocation?: { label: string; splits: { propertyCode: PropertyCode; amount: number }[] };
  glAccount: string;
  frequency: RecurringFrequency;
  amountType: "fixed" | "variable";
  typicalAmount: number;
  amountRange?: { low: number; high: number };
  firstChargeDate: ISODate;
  lastCharge: { date: ISODate; amount: number };
  nextExpected: { date: ISODate; amount: number };
  chargesLast12Months: RecurringCharge[];
  total12Months: number;
  priceChange?: { from: number; to: number; date: ISODate };
  missedCharge?: { expectedDate: ISODate };
  status: "active" | "paused" | "ended";
  endedOn?: ISODate;
  detected: boolean;
  confirmedBy?: { name: string; at: string };
  history: RecurringHistoryEntry[];
};

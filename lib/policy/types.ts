// Plain-English policies. The customer writes the policy; Atmos reads each
// sentence into a check and evaluates card transactions and expenses
// against it, citing the sentence and the evidence it used.

export type PolicyScope = "card" | "expense" | "approvals";

export type PolicyDocument = { id: string; scope: PolicyScope; text: string; version: number; editedBy: string; editedAt: string };

export type EvidenceSource = "Receipt" | "Card network" | "Opera Cloud" | "Mews" | "Micros" | "ADP" | "Microsoft 365 calendar" | "Atmos" | "Card policy" | "Expense policy";

export type PolicyAppliesTo =
  | { kind: "everyone"; label?: string }
  | { kind: "roles"; roles: string[]; label?: string }
  | { kind: "departments"; departments: string[]; label?: string }
  | { kind: "properties"; properties: string[]; label?: string }
  | { kind: "cardholders"; ids: string[]; label?: string };

export type PolicySubject =
  | { kind: "any"; label?: string }
  | { kind: "merchants"; merchants: string[]; label?: string }
  | { kind: "mcc"; mccs: string[]; label?: string }
  | { kind: "expense-category"; categories: string[]; label?: string }
  | { kind: "ride"; label?: string }
  | { kind: "meal"; label?: string }
  | { kind: "lodging"; label?: string }
  | { kind: "mileage"; label?: string }
  | { kind: "alcohol"; label?: string }
  | { kind: "training"; label?: string }
  | { kind: "gift-card-or-cash"; label?: string };

export type PolicyCondition =
  | { kind: "group-on-books"; daysBefore: number }
  | { kind: "beo-bar-package"; windowDays: number }
  | { kind: "business-trip-for-airport" }
  | { kind: "same-city-properties" }
  | { kind: "traveling-between-properties" }
  | { kind: "hotelify-property-within-miles"; miles: number }
  | { kind: "not-home-commute" };

export type PolicyLimits = {
  perPurchase?: number;
  perPerson?: number;
  perDay?: number;
  /** City → daily limit, overriding perDay. */
  perDayByCity?: Record<string, number>;
  perNight?: number;
  perMonth?: number;
  perMile?: "configured";
};

export type PolicyRequirements = {
  itemizedReceiptAbove?: number;
  receiptAbove?: number;
  /** Days after the purchase to provide the receipt. */
  receiptWithinDays?: number;
  attendeeNames?: boolean;
  priorApprovalByRole?: string;
  priorApprovalAbove?: number;
  submitWithinDays?: number;
};

export type PolicyCheck = {
  appliesTo: PolicyAppliesTo;
  subject: PolicySubject;
  conditions: PolicyCondition[];
  limits: PolicyLimits;
  requirements: PolicyRequirements;
  effect: "allow" | "block";
  /** Plain-words summary shown in "How Atmos reads this". */
  summary?: string;
  /** Systems the check reads from. */
  context?: EvidenceSource[];
};

export type PolicyClause = {
  id: string;
  sentenceIndex: number;
  sourceText: string;
  check: PolicyCheck | null;
  mappingStatus: "mapped" | "not-mapped";
  /** Character range of the sentence in the policy text. */
  start: number;
  end: number;
};

export type PolicyEvidence = { label: string; value?: string; source: EvidenceSource };

export type PolicyStatus = "within" | "needs-info" | "outside" | "overridden";

export type PolicyResult = {
  status: PolicyStatus;
  clauseIds: string[];
  evidence: PolicyEvidence[];
  missing?: string[];
  override?: { by: string; note: string; at: string };
};

/** A card transaction or expense, normalized for evaluation. */
export type PolicyItem = {
  kind: "card" | "expense";
  id: string;
  date: string;
  merchant: string;
  mcc: string | null;
  category: string;
  amount: number;
  personId: string;
  personName: string;
  propertyCode: string;
  receipt: boolean;
  submittedAt: string | null;
};

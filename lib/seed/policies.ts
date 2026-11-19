import type { PolicyCheck, PolicyDocument } from "@/lib/policy/types";
import type { CardPolicy, Permission, Role } from "@/lib/types";

export const ROLES: Role[] = ["Admin", "CFO", "Regional Controller", "AP Manager", "AP Clerk", "General Manager", "Department Head", "Viewer"];

export const PERMISSIONS: { id: Permission; label: string }[] = [
  { id: "view-bills", label: "View bills" },
  { id: "create-bills", label: "Create and edit bills" },
  { id: "approve-bills", label: "Approve bills up to limit" },
  { id: "choose-flexpay", label: "Choose FlexPay" },
  { id: "schedule-payments", label: "Schedule and cancel payments" },
  { id: "manage-vendors", label: "Manage vendors" },
  { id: "approve-vendor-bank", label: "Approve vendor bank changes" },
  { id: "manage-workflows", label: "Manage approval workflows" },
  { id: "manage-users", label: "Manage users and roles" },
  { id: "view-credit", label: "View credit and FlexPay" },
  { id: "manage-card", label: "Manage card program" },
];

const ALL = PERMISSIONS.map((p) => p.id);

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  Admin: ALL,
  CFO: ALL,
  "Regional Controller": ["view-bills", "create-bills", "approve-bills", "choose-flexpay", "schedule-payments", "manage-vendors", "approve-vendor-bank", "manage-workflows", "view-credit", "manage-card"],
  "AP Manager": ["view-bills", "create-bills", "approve-bills", "choose-flexpay", "schedule-payments", "manage-vendors", "view-credit"],
  "AP Clerk": ["view-bills", "create-bills", "manage-vendors"],
  "General Manager": ["view-bills", "create-bills", "approve-bills"],
  "Department Head": ["view-bills", "create-bills"],
  Viewer: ["view-bills", "view-credit"],
};

/** Roles shipped with Atmos. Custom roles (added by the team) are editable. */
export const BUILT_IN_ROLES = new Set<string>(ROLES);

export const APPROVAL_LIMITS: Partial<Record<Role, number | null>> = {
  "General Manager": 25_000,
  "AP Manager": 50_000,
  "Regional Controller": 250_000,
  CFO: null,
};

export const CARD_POLICIES: CardPolicy[] = [
  { id: "CP-1", role: "General Manager", monthlyLimit: 25_000, perTransactionLimit: 5_000, allowedCategories: ["All categories"], receiptRequiredAbove: 75, memoRequired: true },
  { id: "CP-2", role: "Department Head", monthlyLimit: 15_000, perTransactionLimit: 2_500, allowedCategories: ["Food and beverage", "Cleaning and janitorial", "Guest amenities", "Maintenance and repairs"], receiptRequiredAbove: 75, memoRequired: true },
  { id: "CP-3", role: "AP Manager", monthlyLimit: 30_000, perTransactionLimit: 10_000, allowedCategories: ["Software", "Advertising", "Office supplies"], receiptRequiredAbove: 25, memoRequired: false },
  { id: "CP-4", role: "Regional Controller", monthlyLimit: 10_000, perTransactionLimit: 2_500, allowedCategories: ["Office supplies", "Software"], receiptRequiredAbove: 25, memoRequired: false },
];

// ---------------------------------------------------------------------------
// Plain-English policies, written by Hotelify. Atmos never writes policy
// text; these are the customer's own documents and their version history.


export const CARD_POLICY_TEXT = `1. Kitchen and F&B staff can buy food and beverage supplies from our approved distributors (Sysco, US Foods and Restaurant Depot) with no per-purchase limit.
2. Grocery store purchases are allowed up to $500 each, but only within 7 days before or during a group or banquet the property has on the books.
3. Alcohol can only be bought for a banquet whose BEO includes a bar package.
4. General managers can use rideshare to travel between Hotelify properties in the same city. Rides to or from an airport need a business trip on their calendar.
5. Meals with vendors or guests need the names of everyone attending and must stay under $75 per person, including tip.
6. Every purchase over $75 needs an itemized receipt within 7 days.
7. No personal purchases, gift cards or cash advances.`;

export const EXPENSE_POLICY_TEXT = `1. Employees traveling between properties for work get a $65 daily meal allowance, or $85 in New York and San Francisco.
2. Overnight stays must be at a Hotelify property when one is within 25 miles; otherwise up to $250 a night.
3. Mileage between properties is reimbursed at [IRS MILEAGE RATE] per mile. Commuting to your home property is not reimbursed.
4. Training and certifications over $500 need GM approval before purchase.
5. Receipts are required for anything over $25.
6. Expenses must be submitted within 30 days.`;

export const WORKFLOW_POLICY_TEXT = `1. Every bill needs approval from the property's general manager.
2. Bills over $10,000 also need the regional controller.
3. Bills over $100,000, and any capital expenditure, also need the CFO.
4. Any bill paid with FlexPay needs the regional controller.
5. A vendor's first bill needs the AP manager.`;

const CARD_V2 = CARD_POLICY_TEXT.replace("$75 per person", "$60 per person");
const CARD_V1 = CARD_V2.split("\n")
  .filter((l) => !l.startsWith("4."))
  .map((l, i) => l.replace(/^\d+\./, `${i + 1}.`))
  .join("\n");

export const POLICY_VERSIONS: PolicyDocument[] = [
  { id: "card-v1", scope: "card", text: CARD_V1, version: 1, editedBy: "u-marcus", editedAt: "2026-03-02T10:15:00-05:00" },
  { id: "card-v2", scope: "card", text: CARD_V2, version: 2, editedBy: "u-amanda", editedAt: "2026-06-18T16:40:00-04:00" },
  { id: "card-v3", scope: "card", text: CARD_POLICY_TEXT, version: 3, editedBy: "u-amanda", editedAt: "2026-10-12T11:05:00-04:00" },
  { id: "expense-v1", scope: "expense", text: EXPENSE_POLICY_TEXT.replace("Receipts are required for anything over $25.", "Receipts are required for anything over $50."), version: 1, editedBy: "u-marcus", editedAt: "2026-02-10T09:30:00-05:00" },
  { id: "expense-v2", scope: "expense", text: EXPENSE_POLICY_TEXT, version: 2, editedBy: "u-amanda", editedAt: "2026-09-14T14:20:00-04:00" },
  { id: "approvals-v1", scope: "approvals", text: WORKFLOW_POLICY_TEXT, version: 1, editedBy: "u-amanda", editedAt: "2026-08-03T09:00:00-04:00" },
];

/**
 * Seeded interpretations, keyed by sentence text. `params` lists, in order,
 * which check fields the sentence's numbers fill, so a sentence edited only
 * in its numbers keeps the same structure with the new values. In
 * `summary`, {$n} is the nth number as money and {n} as a plain number.
 */
export type SeededInterpretation = { sentence: string; check: PolicyCheck; params: string[] };

const everyone = { kind: "everyone" as const, label: "Everyone" };

export const SEEDED_INTERPRETATIONS: SeededInterpretation[] = [
  {
    sentence: "Kitchen and F&B staff can buy food and beverage supplies from our approved distributors (Sysco, US Foods and Restaurant Depot) with no per-purchase limit.",
    params: [],
    check: { appliesTo: { kind: "departments", departments: ["Culinary", "F&B"], label: "Kitchen and F&B staff" }, subject: { kind: "merchants", merchants: ["Sysco", "US Foods", "Restaurant Depot"], label: "approved distributors" }, conditions: [], limits: {}, requirements: {}, effect: "allow", summary: "Kitchen and F&B staff · approved distributors · no per-purchase limit", context: ["ADP", "Card network"] },
  },
  {
    sentence: "Grocery store purchases are allowed up to $500 each, but only within 7 days before or during a group or banquet the property has on the books.",
    params: ["limits.perPurchase", "conditions.0.daysBefore"],
    check: { appliesTo: everyone, subject: { kind: "mcc", mccs: ["5411"], label: "Grocery stores" }, conditions: [{ kind: "group-on-books", daysBefore: 7 }], limits: { perPurchase: 500 }, requirements: {}, effect: "allow", summary: "Grocery stores · up to {$0} each · within {1} days before or during a group or banquet", context: ["Card network", "Opera Cloud", "Mews"] },
  },
  {
    sentence: "Alcohol can only be bought for a banquet whose BEO includes a bar package.",
    params: [],
    check: { appliesTo: everyone, subject: { kind: "alcohol", label: "Alcohol" }, conditions: [{ kind: "beo-bar-package", windowDays: 7 }], limits: {}, requirements: {}, effect: "allow", summary: "Alcohol · only for a banquet whose BEO has a bar package (within 7 days)", context: ["Card network", "Opera Cloud", "Mews"] },
  },
  {
    sentence: "General managers can use rideshare to travel between Hotelify properties in the same city. Rides to or from an airport need a business trip on their calendar.",
    params: [],
    check: { appliesTo: { kind: "roles", roles: ["General Manager"], label: "General managers" }, subject: { kind: "ride", label: "Rideshare" }, conditions: [{ kind: "same-city-properties" }, { kind: "business-trip-for-airport" }], limits: {}, requirements: {}, effect: "allow", summary: "General managers · rideshare between properties in the same city · airport rides need a business trip on the calendar", context: ["ADP", "Receipt", "Microsoft 365 calendar"] },
  },
  {
    sentence: "Meals with vendors or guests need the names of everyone attending and must stay under $75 per person, including tip.",
    params: ["limits.perPerson"],
    check: { appliesTo: everyone, subject: { kind: "meal", label: "Meals with vendors or guests" }, conditions: [], limits: { perPerson: 75 }, requirements: { attendeeNames: true }, effect: "allow", summary: "Meals with vendors or guests · under {$0} per person including tip · attendee names", context: ["Receipt", "Card network"] },
  },
  {
    sentence: "Every purchase over $75 needs an itemized receipt within 7 days.",
    params: ["requirements.itemizedReceiptAbove", "requirements.receiptWithinDays"],
    check: { appliesTo: everyone, subject: { kind: "any", label: "Every purchase" }, conditions: [], limits: {}, requirements: { itemizedReceiptAbove: 75, receiptWithinDays: 7 }, effect: "allow", summary: "Every purchase over {$0} · itemized receipt within {1} days", context: ["Receipt"] },
  },
  {
    sentence: "No personal purchases, gift cards or cash advances.",
    params: [],
    check: { appliesTo: everyone, subject: { kind: "gift-card-or-cash", label: "Gift cards and cash advances" }, conditions: [], limits: {}, requirements: {}, effect: "block", summary: "Gift cards, cash advances and personal purchases · not allowed", context: ["Card network", "Receipt"] },
  },
  {
    sentence: "Employees traveling between properties for work get a $65 daily meal allowance, or $85 in New York and San Francisco.",
    params: ["limits.perDay", "limits.perDayByCity.*"],
    check: { appliesTo: everyone, subject: { kind: "meal", label: "Meals while traveling between properties" }, conditions: [{ kind: "traveling-between-properties" }], limits: { perDay: 65, perDayByCity: { "New York": 85, "San Francisco": 85 } }, requirements: {}, effect: "allow", summary: "Meals while traveling between properties · {$0} a day · {$1} in New York and San Francisco", context: ["Microsoft 365 calendar", "Receipt"] },
  },
  {
    sentence: "Overnight stays must be at a Hotelify property when one is within 25 miles; otherwise up to $250 a night.",
    params: ["conditions.0.miles", "limits.perNight"],
    check: { appliesTo: everyone, subject: { kind: "lodging", label: "Overnight stays" }, conditions: [{ kind: "hotelify-property-within-miles", miles: 25 }], limits: { perNight: 250 }, requirements: {}, effect: "allow", summary: "Overnight stays · a Hotelify property within {0} miles · otherwise up to {$1} a night", context: ["Opera Cloud", "Mews", "Receipt"] },
  },
  {
    sentence: "Mileage between properties is reimbursed at [IRS MILEAGE RATE] per mile. Commuting to your home property is not reimbursed.",
    params: [],
    check: { appliesTo: everyone, subject: { kind: "mileage", label: "Mileage between properties" }, conditions: [{ kind: "not-home-commute" }], limits: { perMile: "configured" }, requirements: {}, effect: "allow", summary: "Mileage between properties · the mileage rate in policy settings · no commuting to the home property", context: ["ADP", "Atmos"] },
  },
  {
    sentence: "Training and certifications over $500 need GM approval before purchase.",
    params: ["requirements.priorApprovalAbove"],
    check: { appliesTo: everyone, subject: { kind: "training", label: "Training and certifications" }, conditions: [], limits: {}, requirements: { priorApprovalByRole: "General Manager", priorApprovalAbove: 500 }, effect: "allow", summary: "Training and certifications over {$0} · GM approval before purchase", context: ["Atmos"] },
  },
  {
    sentence: "Receipts are required for anything over $25.",
    params: ["requirements.receiptAbove"],
    check: { appliesTo: everyone, subject: { kind: "any", label: "Every expense" }, conditions: [], limits: {}, requirements: { receiptAbove: 25 }, effect: "allow", summary: "Every expense over {$0} · receipt", context: ["Receipt"] },
  },
  {
    sentence: "Expenses must be submitted within 30 days.",
    params: ["requirements.submitWithinDays"],
    check: { appliesTo: everyone, subject: { kind: "any", label: "Every expense" }, conditions: [], limits: {}, requirements: { submitWithinDays: 30 }, effect: "allow", summary: "Every expense · submitted within {0} days", context: ["Atmos"] },
  },
];

import type { Role, User } from "@/lib/types";

// Every notification Atmos sends, grouped by category. Each event lists who
// can receive it (roles and permissions), its default channels, whether it
// is required, and whether it is urgent (sent during quiet hours).

export const CHANNELS = ["email", "sms", "push", "slack", "teams", "inApp"] as const;
export type Channel = (typeof CHANNELS)[number];
export const CHANNEL_LABEL: Record<Channel, string> = { email: "Email", sms: "SMS", push: "Push", slack: "Slack", teams: "Teams", inApp: "In-app" };
export const CHANNEL_NAME: Record<Channel, string> = { email: "email", sms: "SMS", push: "push", slack: "Slack", teams: "Microsoft Teams", inApp: "in-app" };

/** Channels quiet hours hold back. Email and in-app are never held. */
export const QUIET_HOURS_CHANNELS: Channel[] = ["sms", "push", "slack", "teams"];

export const NOTIFICATION_CATEGORIES = ["card", "expenses", "billpay", "payments", "banking", "connections", "required"] as const;
export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];
export const CATEGORY_LABEL: Record<NotificationCategory, string> = {
  card: "Card",
  expenses: "Expenses and policy",
  billpay: "BillPay",
  payments: "Payments and credit",
  banking: "Banking",
  connections: "Connections and accounting",
  required: "Required",
};

/** Roles and permissions an event can be addressed to. */
export type Audience =
  | Role
  | "everyone"
  | "cardholder"
  | "card-admin"
  | "virtual-card-owner"
  | "submitter"
  | "manager"
  | "approver"
  | "bill-creator"
  | "ap"
  | "vendor-approver"
  | "property-gm";

export type ThresholdUnit = "usd" | "days" | "percent" | "hours";
export type Threshold = { key: string; label?: string; unit: ThresholdUnit; default: number; options?: number[] };

export type NotificationEvent = {
  id: string;
  category: NotificationCategory;
  label: string;
  description: string;
  audience: Audience[];
  defaultChannels: Channel[];
  required: boolean;
  urgent: boolean;
  supportsReply: boolean;
  /** Configurable values; the label shows `{threshold}` where the first one goes. */
  thresholds?: Threshold[];
  /** Property-specific events follow the user's "Notify me about" properties. */
  propertySpecific: boolean;
};

const ev = (e: Omit<NotificationEvent, "required" | "urgent" | "supportsReply" | "propertySpecific"> & Partial<Pick<NotificationEvent, "required" | "urgent" | "supportsReply" | "propertySpecific">>): NotificationEvent => ({ required: false, urgent: false, supportsReply: false, propertySpecific: true, ...e });

export const NOTIFICATION_EVENTS: NotificationEvent[] = [
  // Card
  ev({ id: "card-posted", category: "card", label: "Card transaction posted", description: "Receipt confirmation when a charge posts to your card.", audience: ["cardholder"], defaultChannels: ["push", "inApp"] }),
  ev({ id: "card-declined", category: "card", label: "Transaction declined", description: "A charge was declined, with the reason.", audience: ["cardholder", "card-admin"], defaultChannels: ["push", "sms", "inApp"] }),
  ev({ id: "card-items-needed", category: "card", label: "Receipt, memo or coding needed", description: "A transaction is missing a receipt, memo or GL coding.", audience: ["cardholder"], defaultChannels: ["email", "push", "inApp"], supportsReply: true }),
  ev({ id: "vcc-declined", category: "card", label: "Virtual card charge declined or over its per-charge cap", description: "A merchant charge on a virtual card was declined.", audience: ["virtual-card-owner", "card-admin"], defaultChannels: ["email", "inApp"] }),
  ev({ id: "recurring-price-change", category: "card", label: "Recurring charge price changed", description: "A recurring charge's latest amount differs from the one before it by more than 5%.", audience: ["cardholder", "virtual-card-owner", "card-admin", "Regional Controller"], defaultChannels: ["email", "inApp"] }),
  ev({ id: "recurring-missed", category: "card", label: "Expected recurring charge missed", description: "A recurring charge didn't arrive within 5 days after its expected date.", audience: ["cardholder", "virtual-card-owner", "card-admin"], defaultChannels: ["email", "inApp"] }),
  ev({ id: "card-shipped", category: "card", label: "Card shipped and activation reminder", description: "A new card shipped, and the card is not activated yet.", audience: ["cardholder"], defaultChannels: ["email", "inApp"] }),
  ev({ id: "card-changed", category: "card", label: "Card frozen, unfrozen or limit changed", description: "A card's status or limit changed.", audience: ["cardholder", "card-admin"], defaultChannels: ["email", "inApp"] }),
  ev({ id: "card-large", category: "card", label: "Large transaction over {threshold}", description: "A single card charge above the amount.", audience: ["card-admin", "Regional Controller", "CFO"], defaultChannels: ["email", "inApp"], thresholds: [{ key: "card-large", unit: "usd", default: 5_000 }] }),
  // Expenses and policy
  ev({ id: "policy-info-needed", category: "expenses", label: "Information needed to meet policy", description: "A transaction or expense is missing what its policy sentence asks for.", audience: ["submitter"], defaultChannels: ["email", "push", "inApp"], supportsReply: true }),
  ev({ id: "policy-outside", category: "expenses", label: "Transaction or expense outside policy", description: "A transaction or expense doesn't meet a policy sentence.", audience: ["submitter", "manager", "card-admin"], defaultChannels: ["email", "inApp"] }),
  ev({ id: "expense-approval", category: "expenses", label: "Expense report waiting for your approval", description: "An expense report is waiting on you.", audience: ["approver"], defaultChannels: ["email", "inApp"] }),
  ev({ id: "reimbursement", category: "expenses", label: "Reimbursement approved and reimbursement paid", description: "Your out-of-pocket expenses were approved or paid.", audience: ["submitter"], defaultChannels: ["email", "inApp"] }),
  ev({ id: "policy-updated", category: "expenses", label: "Card or expense policy updated to a new version", description: "A policy was saved as a new version.", audience: ["everyone"], defaultChannels: ["email", "inApp"], propertySpecific: false }),
  // BillPay
  ev({ id: "bill-approval", category: "billpay", label: "Invoice waiting for your approval", description: "An invoice reached your step in its approval chain.", audience: ["approver"], defaultChannels: ["email", "push", "inApp"], supportsReply: true }),
  ev({ id: "bill-reminder", category: "billpay", label: "Approval reminder: invoice still waiting after {threshold}", description: "An invoice has waited at your step for the number of days.", audience: ["approver"], defaultChannels: ["email", "inApp"], thresholds: [{ key: "bill-reminder", unit: "days", default: 2, options: [1, 2, 3, 5] }] }),
  ev({ id: "bill-due-unapproved", category: "billpay", label: "Invoice due in {threshold} and not yet approved", description: "An invoice is due soon and still waiting for approval.", audience: ["AP Manager", "Regional Controller"], defaultChannels: ["email", "inApp"], thresholds: [{ key: "bill-due-unapproved", unit: "days", default: 3, options: [1, 2, 3, 5, 7] }] }),
  ev({ id: "bill-sent-back", category: "billpay", label: "Invoice sent back to you", description: "An approver sent an invoice back with a note.", audience: ["bill-creator"], defaultChannels: ["email", "inApp"] }),
  ev({ id: "bill-approved", category: "billpay", label: "Invoice approved and payment scheduled", description: "The last approver approved an invoice and its payment is scheduled.", audience: ["bill-creator", "ap"], defaultChannels: ["inApp"] }),
  ev({ id: "bill-draft", category: "billpay", label: "New invoice draft received by email or upload", description: "An invoice arrived in the inbox or was uploaded.", audience: ["AP Manager", "AP Clerk"], defaultChannels: ["inApp"] }),
  ev({ id: "payment-sent", category: "billpay", label: "Payment sent and payment settled", description: "An ACH payment went out or settled.", audience: ["ap"], defaultChannels: ["inApp"] }),
  ev({ id: "payment-failed", category: "billpay", label: "Payment failed or returned", description: "An ACH payment failed or was returned, with the return code.", audience: ["ap", "Regional Controller", "CFO"], defaultChannels: ["email", "sms", "inApp"], urgent: true }),
  ev({ id: "vendor-bank-change", category: "billpay", label: "Vendor bank details changed or new vendor waiting for approval", description: "Vendor details are waiting for review.", audience: ["vendor-approver"], defaultChannels: ["email", "sms", "inApp"], urgent: true, propertySpecific: false }),
  // Payments and credit
  ev({ id: "statement-ready", category: "payments", label: "Card statement ready", description: "A card statement closed.", audience: ["card-admin", "Regional Controller", "CFO"], defaultChannels: ["email", "inApp"], propertySpecific: false }),
  ev({ id: "statement-due", category: "payments", label: "Statement payment due in {threshold}", description: "A card statement payment is coming up.", audience: ["card-admin", "Regional Controller", "CFO"], defaultChannels: ["email", "inApp"], thresholds: [{ key: "statement-due", unit: "days", default: 3, options: [1, 2, 3, 5, 7] }], propertySpecific: false }),
  ev({ id: "flexpay-due", category: "payments", label: "FlexPay repayment due in {threshold}", description: "A FlexPay repayment is coming up.", audience: ["Regional Controller", "CFO", "AP Manager"], defaultChannels: ["email", "inApp"], thresholds: [{ key: "flexpay-due", unit: "days", default: 3, options: [1, 2, 3, 5, 7] }] }),
  ev({ id: "autopay", category: "payments", label: "Autopay processed (statement or FlexPay)", description: "An autopay debit was sent.", audience: ["Regional Controller", "CFO", "AP Manager"], defaultChannels: ["email", "inApp"] }),
  ev({ id: "sub-limit", category: "payments", label: "Property card or FlexPay sub-limit reached {threshold}", description: "A property's card or FlexPay use reached the share of its sub-limit, and again at 100%.", audience: ["property-gm", "Regional Controller", "CFO"], defaultChannels: ["email", "inApp"], thresholds: [{ key: "sub-limit", unit: "percent", default: 80, options: [50, 70, 80, 90] }] }),
  // Banking
  ev({ id: "balance-low", category: "banking", label: "Virtual account balance below threshold", description: "A virtual account's available balance went below its threshold:", audience: ["Regional Controller", "CFO"], defaultChannels: ["email", "inApp"], thresholds: [{ key: "balance-low.operating", label: "Operating", unit: "usd", default: 50_000 }, { key: "balance-low.payroll", label: "Payroll", unit: "usd", default: 25_000 }, { key: "balance-low.reserve", label: "Reserve", unit: "usd", default: 100_000 }] }),
  ev({ id: "daily-limit", category: "banking", label: "Daily outgoing limit {threshold} used on a virtual account", description: "Today's outgoing reached the share of the bank's daily limit.", audience: ["Regional Controller", "CFO", "AP Manager"], defaultChannels: ["email", "inApp"], thresholds: [{ key: "daily-limit", unit: "percent", default: 80, options: [50, 70, 80, 90] }] }),
  // Connections and accounting
  ev({ id: "connection-degraded", category: "connections", label: "Connection disconnected", description: "A connection was disconnected, for example when an admin revokes access.", audience: ["Admin", "Regional Controller"], defaultChannels: ["email", "inApp"], urgent: true }),
  ev({ id: "sage-pending", category: "connections", label: "Sage Intacct entries pending more than {threshold}", description: "Journal lines have waited longer than this to post.", audience: ["Admin", "Regional Controller"], defaultChannels: ["email", "inApp"], thresholds: [{ key: "sage-pending", unit: "hours", default: 1, options: [1, 2, 4, 8] }], propertySpecific: false }),
  // Required
  ev({ id: "security", category: "required", label: "Security alerts", description: "New sign-in, 2-step verification changed, password changed.", audience: ["everyone"], defaultChannels: ["email", "inApp"], required: true, urgent: true, propertySpecific: false }),
  ev({ id: "legal", category: "required", label: "Terms, fee and legal notices", description: "Changes to terms, fees and legal notices.", audience: ["everyone"], defaultChannels: ["email", "inApp"], required: true, propertySpecific: false }),
];

/** Channels a required event always uses. */
export const REQUIRED_CHANNELS: Channel[] = ["email", "inApp"];

export function eventById(id: string): NotificationEvent {
  return NOTIFICATION_EVENTS.find((e) => e.id === id)!;
}

export const NOTIFICATION_ROLES = ["Admin", "CFO", "Regional Controller", "AP Manager", "AP Clerk", "General Manager", "Department Head", "Cardholder", "Viewer"] as const;
export type NotificationRole = (typeof NOTIFICATION_ROLES)[number];

/** What a user holds beyond their role, from the seed: cards they hold or own. */
export type UserFacts = { hasCard: boolean; ownsVirtualCard: boolean; submitsExpenses: boolean };

/** Every audience token that applies to a user. */
export function audienceOf(user: Pick<User, "role" | "approvalLimit">, facts: UserFacts): Set<Audience> {
  const out = new Set<Audience>(["everyone", user.role]);
  if (facts.hasCard) out.add("cardholder");
  if (facts.ownsVirtualCard) out.add("virtual-card-owner");
  if (facts.submitsExpenses || facts.hasCard) out.add("submitter");
  if (["Admin", "CFO", "AP Manager"].includes(user.role)) out.add("card-admin");
  if (["General Manager", "Regional Controller", "CFO"].includes(user.role)) out.add("manager");
  if (user.approvalLimit !== 0) out.add("approver");
  if (["AP Clerk", "AP Manager", "Department Head"].includes(user.role)) out.add("bill-creator");
  if (["AP Clerk", "AP Manager"].includes(user.role)) out.add("ap");
  if (["AP Manager", "Regional Controller", "CFO", "Admin"].includes(user.role)) out.add("vendor-approver");
  if (user.role === "General Manager") out.add("property-gm");
  return out;
}

/** The events a user can receive. */
export function eventsFor(user: Pick<User, "role" | "approvalLimit">, facts: UserFacts): NotificationEvent[] {
  const mine = audienceOf(user, facts);
  return NOTIFICATION_EVENTS.filter((e) => e.audience.some((a) => mine.has(a)));
}

/** The audience tokens a role has, for Company defaults ("Cardholder" means a cardholder with no other role). */
export function audienceOfRole(role: NotificationRole): Set<Audience> {
  if (role === "Cardholder") return new Set<Audience>(["everyone", "cardholder", "submitter"]);
  const approvalLimit = ["AP Clerk", "Viewer", "Department Head"].includes(role) ? 0 : 1;
  return audienceOf({ role, approvalLimit }, { hasCard: ["General Manager", "Department Head", "AP Manager"].includes(role), ownsVirtualCard: ["AP Manager", "General Manager"].includes(role), submitsExpenses: role !== "Viewer" });
}

export function eventsForRole(role: NotificationRole): NotificationEvent[] {
  const mine = audienceOfRole(role);
  return NOTIFICATION_EVENTS.filter((e) => e.audience.some((a) => mine.has(a)));
}

export function formatThreshold(t: Threshold, value: number): string {
  if (t.unit === "usd") return `$${value.toLocaleString("en-US")}`;
  if (t.unit === "percent") return `${value}%`;
  if (t.unit === "days") return `${value} ${value === 1 ? "day" : "days"}`;
  return `${value} ${value === 1 ? "hour" : "hours"}`;
}

/** "email, SMS and Slack" */
export function channelList(channels: Channel[]): string {
  const names = channels.map((c) => CHANNEL_NAME[c]);
  if (names.length <= 1) return names[0] ?? "no channels";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

import { CHANNELS, NOTIFICATION_EVENTS, NOTIFICATION_ROLES, REQUIRED_CHANNELS, eventsForRole, type Channel, type NotificationRole } from "@/lib/config/notification-events";
import type { PropertyCode, Role, User } from "@/lib/types";
import { USERS } from "./users";
import { PROPERTIES, REGIONS } from "./properties";
import { CARDS, CARD_STATEMENTS, CARD_TRANSACTIONS } from "./card";
import { loanForBill } from "./flexpay-loans";
import { FLEXPAY_SUB_LIMITS } from "@/lib/config/credit";
import { BILLS } from "./bills";
import { formatAgentDay } from "@/lib/data/agents";
import { planFollowUps } from "@/lib/data/agent-plan";
import { BASE_VENDORS as VENDORS } from "./vendors";
import { EXPENSES } from "./expenses";

// Notification preferences: each user's channels per event, the company's
// defaults by role, connected channels and in-app notifications for Amanda.

export type ChannelMatrix = Record<string, Partial<Record<Channel, boolean>>>;

export type UserNotificationPrefs = {
  userId: string;
  channels: ChannelMatrix;
  propertyScope: "all" | PropertyCode[];
  quietHours: { enabled: boolean; start: string; end: string; timeZone: string };
  digest: { daily: { enabled: boolean; time: string; sections: string[] }; weekly: { enabled: boolean; day: string; time: string; sections: string[] } };
  thresholds: Record<string, number>;
  replyToComplete: boolean;
  reminders: { firstAfterDays: number; everyDays: number; max: number };
  customized: boolean;
};

export type RoutingRule = { id: string; target: string; propertyScope: "all" | PropertyCode[]; channel: string; active: boolean };

export type CompanyNotificationDefaults = {
  allowedChannels: Record<Channel, boolean>;
  defaultsByRole: Record<NotificationRole, ChannelMatrix>;
  requiredByCompany: Partial<Record<NotificationRole, string[]>>;
  slackRouting: RoutingRule[];
  teamsRouting: RoutingRule[];
  slack: { connected: boolean; workspace: string; connectedBy: string | null };
  teams: { connected: boolean; workspace: string | null; tenant: string | null; connectedBy: string | null; connectedAt: string | null };
};

export const DAILY_DIGEST_SECTIONS = ["Invoices waiting for you", "Payments going out today and tomorrow", "Card transactions missing items", "Items outside policy", "Balances below threshold", "Connection status"];
export const WEEKLY_SECTIONS = ["Spend by property vs last week", "Cost per occupied room by property", "FlexPay and statement payments due next 7 days"];

export const TEAMS_CHANNELS = ["Finance > Approvals", "Finance > AP alerts", "Finance > Systems", "Hotel Finance > Northeast", "Hotel Finance > Southeast", "Hotel Finance > Midwest", "Hotel Finance > Southwest", "Hotel Finance > West"];

/** Region groups for routing scopes ("Northeast properties"). */
export const REGION_PROPERTIES: Record<string, PropertyCode[]> = Object.fromEntries(REGIONS.map((r) => [r, PROPERTIES.filter((p) => p.region === r).map((p) => p.code)]));

export const SLACK_CHANNELS = ["#nyc-mid-finance", "#miami-finance", "#ap-alerts", "#finance-systems", "#finance-approvals", "#card-alerts"];

/** Contact details for the signed-in user's channels. */
export const CHANNEL_CONTACTS: Record<string, { smsLast4: string; pushDevices: string[] }> = {
  "u-amanda": { smsLast4: "4417", pushDevices: ["iPhone"] },
};

export const RECEIPTS_EMAIL_ADDRESS = "[RECEIPTS EMAIL ADDRESS]";
export const ATMOS_SMS_NUMBER = "[ATMOS SMS NUMBER]";

/** Teams on by default for General Managers' approval requests and sub-limit events. */
const ROLE_EXTRA: Partial<Record<NotificationRole, Record<string, Channel[]>>> = { "General Manager": { "bill-approval": ["teams"], "sub-limit": ["teams"] } };

function matrixFor(role: NotificationRole): ChannelMatrix {
  const out: ChannelMatrix = {};
  for (const e of eventsForRole(role)) out[e.id] = Object.fromEntries(CHANNELS.map((c) => [c, e.defaultChannels.includes(c) || !!ROLE_EXTRA[role]?.[e.id]?.includes(c)]));
  return out;
}

export const COMPANY_NOTIFICATION_DEFAULTS: CompanyNotificationDefaults = {
  allowedChannels: { email: true, sms: true, push: true, slack: true, teams: true, inApp: true },
  defaultsByRole: Object.fromEntries(NOTIFICATION_ROLES.map((r) => [r, matrixFor(r)])) as Record<NotificationRole, ChannelMatrix>,
  requiredByCompany: { "General Manager": ["bill-approval"], "Regional Controller": ["payment-failed"], CFO: ["payment-failed"] },
  slackRouting: [
    { id: "SR-1", target: "bill-approval", propertyScope: ["NYC-MID"], channel: "#nyc-mid-finance", active: true },
    { id: "SR-2", target: "bill-approval", propertyScope: ["MIA-RBY"], channel: "#miami-finance", active: true },
    { id: "SR-3", target: "payment-failed", propertyScope: "all", channel: "#ap-alerts", active: true },
    { id: "SR-4", target: "vendor-bank-change", propertyScope: "all", channel: "#ap-alerts", active: true },
    { id: "SR-5", target: "connection-degraded", propertyScope: "all", channel: "#finance-systems", active: true },
  ],
  teamsRouting: [
    { id: "TR-1", target: "bill-approval", propertyScope: PROPERTIES.filter((p) => p.region === "Northeast").map((p) => p.code), channel: "Hotel Finance > Northeast", active: true },
    { id: "TR-2", target: "bill-approval", propertyScope: PROPERTIES.filter((p) => p.region === "Southeast").map((p) => p.code), channel: "Hotel Finance > Southeast", active: true },
    { id: "TR-3", target: "payment-failed", propertyScope: "all", channel: "Finance > AP alerts", active: true },
    { id: "TR-4", target: "connection-degraded", propertyScope: "all", channel: "Finance > Systems", active: true },
  ],
  slack: { connected: true, workspace: "hotelify.slack.com", connectedBy: "u-priya" },
  teams: { connected: true, workspace: "Hotelify Group", tenant: "hotelify.onmicrosoft.com", connectedBy: "u-priya", connectedAt: "2026-09-03T10:20:00-04:00" },
};

/** The notification role a user falls under for Company defaults. */
export function notificationRoleOf(role: Role): NotificationRole {
  return (NOTIFICATION_ROLES as readonly string[]).includes(role) ? (role as NotificationRole) : "Viewer";
}

export function userFacts(userId: string) {
  return {
    hasCard: CARDS.some((c) => c.cardholderId === userId && c.status !== "closed"),
    ownsVirtualCard: CARDS.some((c) => c.cardholderId === userId && c.type !== "physical"),
    submitsExpenses: EXPENSES.some((e) => e.employeeId === userId),
  };
}

const THRESHOLD_DEFAULTS: Record<string, number> = Object.fromEntries(NOTIFICATION_EVENTS.flatMap((e) => (e.thresholds ?? []).map((t) => [t.key, t.default])));

function basePrefs(u: User): UserNotificationPrefs {
  const role = notificationRoleOf(u.role);
  const all = Object.fromEntries(NOTIFICATION_EVENTS.map((e) => [e.id, Object.fromEntries(CHANNELS.map((c) => [c, e.defaultChannels.includes(c)]))]));
  return {
    userId: u.id,
    channels: { ...all, ...structuredClone(COMPANY_NOTIFICATION_DEFAULTS.defaultsByRole[role]) },
    propertyScope: "all",
    quietHours: { enabled: true, start: "21:00", end: "07:00", timeZone: "America/New_York" },
    digest: { daily: { enabled: true, time: "07:30", sections: [...DAILY_DIGEST_SECTIONS] }, weekly: { enabled: true, day: "Monday", time: "08:00", sections: [...WEEKLY_SECTIONS] } },
    thresholds: { ...THRESHOLD_DEFAULTS },
    replyToComplete: true,
    reminders: { firstAfterDays: 1, everyDays: 3, max: 3 },
    customized: false,
  };
}

function on(prefs: UserNotificationPrefs, eventId: string, channels: Channel[]) {
  prefs.channels[eventId] = { ...prefs.channels[eventId], ...Object.fromEntries(channels.map((c) => [c, true])) };
}

export const AMANDA_TEAMS = ["bill-approval", "bill-reminder", "payment-failed", "vendor-bank-change", "policy-info-needed", "connection-degraded"];

export const USER_NOTIFICATION_PREFS: Record<string, UserNotificationPrefs> = Object.fromEntries(
  USERS.map((u) => {
    const p = basePrefs(u);
    if (u.id === "u-amanda") {
      p.customized = true;
      on(p, "bill-approval", ["slack", "push"]);
      on(p, "payment-failed", ["slack", "sms", "push"]);
      on(p, "vendor-bank-change", ["sms"]);
      on(p, "connection-degraded", ["slack", "push"]);
      on(p, "balance-low", ["sms"]);
      // Microsoft Teams: on for these six, off for everything else.
      for (const id of Object.keys(p.channels)) p.channels[id] = { ...p.channels[id], teams: false };
      for (const id of AMANDA_TEAMS) on(p, id, ["teams"]);
    }
    if (u.id === "u-marcus" || u.id === "u-priya" || u.id === "u-dana") p.customized = true;
    if (u.id === "u-priya") on(p, "bill-draft", ["email"]);
    if (u.role === "General Manager" && u.scope !== "all") p.propertyScope = [...u.scope];
    for (const e of NOTIFICATION_EVENTS.filter((x) => x.required)) on(p, e.id, REQUIRED_CHANNELS);
    return [u.id, p];
  })
);

// --- In-app notifications for Amanda, the last 7 days --------------------------

export type InAppNotification = { id: string; eventId: string; at: string; fact: string; message: string; href: string; propertyCode: PropertyCode | null; read: boolean };

const n = (id: string, eventId: string, at: string, fact: string, message: string, href: string, propertyCode: PropertyCode | null, read = false): InAppNotification => ({ id, eventId, at, fact, message, href, propertyCode, read });

const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const propName = (code: PropertyCode) => PROPERTIES.find((p) => p.code === code)?.name ?? code;
const vendorName = (id: string | null) => VENDORS.find((v) => v.id === id)?.name ?? "Vendor";
const overLimitTxn = CARD_TRANSACTIONS.find((t) => t.flagReason?.includes("per-charge limit"))!;
const OVER_LIMIT = {
  txn: overLimitTxn,
  at: `${overLimitTxn.date}T${overLimitTxn.time}:00-04:00`,
  day: new Date(`${overLimitTxn.date}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }),
};
const SENT_BACK = BILLS.find((b) => b.status === "sent-back")!;
const SENT_BACK_NOTE = SENT_BACK.history.find((h) => h.action === "Sent back")?.detail ?? "";
const SETTLED = BILLS.filter((b) => b.status === "paid" && b.payment.payDate === "2026-10-14").slice(0, 2);

// Figures that come from the data, so notifications match the screens.
const SEP = CARD_STATEMENTS.find((x) => x.id === "S-2026-09")!;
const dayOf = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const OPEN_LOANS = BILLS.filter((b) => b.payment.flexpay && b.propertyCode).map((b) => ({ b, l: loanForBill(b, "", []) })).filter((x) => x.l && x.l.status !== "repaid");
const DUE_SOON = OPEN_LOANS.filter((x) => x.l!.repayDate >= "2026-10-20" && x.l!.repayDate <= "2026-10-30").sort((a, b) => a.l!.repayDate.localeCompare(b.l!.repayDate))[0] ?? OPEN_LOANS[0];
const FLEX_USE = PROPERTIES.map((p) => {
  const used = OPEN_LOANS.filter((x) => x.b.propertyCode === p.code).reduce((s, x) => s + x.l!.totalRepay, 0);
  return { p, used, limit: FLEXPAY_SUB_LIMITS[p.brand] };
}).sort((a, b) => b.used / b.limit - a.used / a.limit)[0];
const GADS = CARD_TRANSACTIONS.filter((t) => t.cardId === "VC-GOOGLE-ADS" && t.status !== "declined").sort((a, b) => b.date.localeCompare(a.date))[0];
const WAYFAIR = CARD_TRANSACTIONS.find((t) => t.id === "T-5007")!;
const MIDTOWN_WAITING = BILLS.filter((b) => b.status === "needs-approval" && b.propertyCode === "NYC-MID" && !["B-1001", "B-1004"].includes(b.id)).sort((a, b) => b.total - a.total)[0];

// The receipt agent's latest results: one receipt collected, one still being asked for.
const AGENT = planFollowUps(CARD_TRANSACTIONS, []);
const lastAt = (f: (typeof AGENT)[number]) => f.events.at(-1)?.at ?? "";
const COLLECTED = AGENT.filter((f) => f.status === "received").sort((a, b) => lastAt(b).localeCompare(lastAt(a)))[0];
const CHASING = AGENT.filter((f) => f.status === "waiting" && f.events.some((e) => e.kind === "reminder")).sort((a, b) => lastAt(b).localeCompare(lastAt(a)))[0];

export const IN_APP_NOTIFICATIONS: InAppNotification[] = [
  n("N-01", "bill-approval", "2026-10-19T09:12:00-04:00", "Sysco INV-88213 · $16,780.40 · Hotelify Midtown", "Sysco INV-88213 for $16,780.40 at Hotelify Midtown is waiting for your approval. Due Oct 28.", "/billpay/bills/B-1001", "NYC-MID"),
  n("N-02", "card-large", `${OVER_LIMIT.at}`, `${OVER_LIMIT.txn.merchant} · ${usd(OVER_LIMIT.txn.amount)} · ${propName(OVER_LIMIT.txn.propertyCode as PropertyCode)}`, `${OVER_LIMIT.txn.merchant}, ${usd(OVER_LIMIT.txn.amount)} on ${OVER_LIMIT.day} is above the card's per-charge limit and is waiting on GM approval.`, `/card/transactions?txn=${OVER_LIMIT.txn.id}`, OVER_LIMIT.txn.propertyCode === "GROUP" ? null : OVER_LIMIT.txn.propertyCode),
  n("N-03", "card-posted", `${GADS.date}T03:12:00-04:00`, `Google Ads · ${usd(GADS.amount)} · Portfolio · 12 properties`, `Google Ads, ${usd(GADS.amount)} posted to the Google Ads virtual card. Receipt from vendor email.`, "/card/cards/VC-GOOGLE-ADS", null),
  n("N-04", "bill-approval", "2026-10-18T09:10:00-04:00", "Otis Elevator OT-55102 · $214,000.00 · Hotelify Midtown", "Otis Elevator OT-55102 for $214,000.00 at Hotelify Midtown is waiting for your approval. Due Nov 16.", "/billpay/bills/B-1004", "NYC-MID"),
  n("N-05", "policy-outside", "2026-10-18T07:40:00-04:00", "Marlowe's Steakhouse · $412.00 · Hotelify Union Square", "Marlowe's Steakhouse, $412.00 on Oct 9 is $103.00 per person including tip. Card policy, sentence 5.", "/card/transactions?txn=T-5004", "SFO-UNS", true),
  n("N-06", "bill-sent-back", "2026-10-17T16:05:00-04:00", `${vendorName(SENT_BACK.vendorId)} ${SENT_BACK.invoiceNumber} · ${usd(SENT_BACK.total)}`, `${vendorName(SENT_BACK.vendorId)} ${SENT_BACK.invoiceNumber} was sent back: ${SENT_BACK_NOTE}`, `/billpay/bills/${SENT_BACK.id}`, SENT_BACK.propertyCode ?? null),
  n("N-07", "bill-approval", "2026-10-16T10:22:00-04:00", "US Foods UF-552190 · $11,244.18 · Hotelify Resort Bay", "US Foods UF-552190 for $11,244.18 at Hotelify Resort Bay is waiting for your approval. FlexPay 30, due Oct 29.", "/billpay/bills/B-1009", "MIA-RBY"),
  n("N-08", "flexpay-due", "2026-10-16T08:00:00-04:00", `${vendorName(DUE_SOON.b.vendorId)} ${DUE_SOON.b.invoiceNumber} · ${usd(DUE_SOON.l!.totalRepay)} · ${propName(DUE_SOON.b.propertyCode!)}`, `FlexPay repayment for ${vendorName(DUE_SOON.b.vendorId)} ${DUE_SOON.b.invoiceNumber}, ${usd(DUE_SOON.l!.totalRepay)}, is due ${dayOf(DUE_SOON.l!.repayDate)} from Operating · ${DUE_SOON.b.propertyCode}.`, "/credit/flexpay", DUE_SOON.b.propertyCode!, true),
  n("N-09", "autopay", `${SEP.paidDate}T06:30:00-04:00`, `Card statement Sep 2026 · ${usd(SEP.balance)}`, `Autopay sent ${usd(SEP.balance)} for the Sep 2026 card statement on ${dayOf(SEP.paidDate!)}, 3 days before it is due, split across each property's Operating account.`, "/card/statements", null, true),
  n("N-10", "statement-due", "2026-10-14T08:00:00-04:00", `Card statement Sep 2026 · due ${dayOf(SEP.dueDate)}`, `The Sep 2026 card statement, ${usd(SEP.balance)}, is due ${dayOf(SEP.dueDate)}. Autopay pays it on ${dayOf(SEP.paidDate ?? SEP.dueDate)}.`, "/card/statements", null, true),
  n("N-11", "vendor-bank-change", "2026-10-12T14:08:00-04:00", "Lather and Co. Amenities · bank details changed", "Lather and Co. Amenities changed its bank details. The change is waiting for approval.", "/billpay/vendors/approvals", null),
  n("N-12", "payment-sent", "2026-10-15T10:02:00-04:00", `${vendorName(SETTLED[0].vendorId)} ${SETTLED[0].invoiceNumber} · ${usd(SETTLED[0].total)}`, `ACH to ${vendorName(SETTLED[0].vendorId)} for ${usd(SETTLED[0].total)} settled.`, "/billpay/payments-out?tab=settled", SETTLED[0].propertyCode ?? null),
  n("N-13", "payment-sent", "2026-10-15T10:02:00-04:00", `${vendorName(SETTLED[1].vendorId)} ${SETTLED[1].invoiceNumber} · ${usd(SETTLED[1].total)}`, `ACH to ${vendorName(SETTLED[1].vendorId)} for ${usd(SETTLED[1].total)} settled.`, "/billpay/payments-out?tab=settled", SETTLED[1].propertyCode ?? null, true),
  n("N-14", "bill-reminder", "2026-10-15T09:00:00-04:00", "Ecolab 7741-0098 · $22,316.75 · 12 properties", "Ecolab 7741-0098 for $22,316.75 has waited 2 days at your approval step.", "/billpay/bills/B-1003", null, true),
  n("N-15", "vcc-declined", "2026-10-13T08:40:00-04:00", "Oracle Hospitality · $2,640.00 · Hotelify Midtown", "Oracle Hospitality, $2,640.00 on Oct 1 was declined: over the card's per-charge cap of $2,400.00.", "/card/cards/VC-OP-NYC-MID", "NYC-MID", true),
  n("N-16", "card-large", "2026-10-15T11:24:00-04:00", `Wayfair Professional · ${usd(WAYFAIR.amount)} · Hotelify Airport`, `Wayfair Professional, ${usd(WAYFAIR.amount)} at Hotelify Airport was declined: over Hotelify Airport card sub-limit.`, "/card/transactions?txn=T-5007", "ORD-APT", true),
  n("N-17", "sub-limit", "2026-10-14T09:15:00-04:00", `${FLEX_USE.p.name} · FlexPay ${Math.round((FLEX_USE.used / FLEX_USE.limit) * 100)}% of sub-limit`, `${FLEX_USE.p.name} FlexPay balance is ${usd(FLEX_USE.used)}, ${Math.round((FLEX_USE.used / FLEX_USE.limit) * 100)}% of its ${usd(FLEX_USE.limit).replace(".00", "")} sub-limit.`, "/credit", FLEX_USE.p.code, true),
  n("N-18", "bill-due-unapproved", "2026-10-17T08:00:00-04:00", "Coastal Linen Co. CL-20931 · $9,412.00 · Hotelify Harbourside", "Coastal Linen Co. CL-20931 for $9,412.00 at Hotelify Harbourside is due in 3 days and not approved. Flagged as a possible duplicate.", "/billpay/bills/B-1002", "BOS-HBR"),
  n("N-19", "expense-approval", "2026-10-14T17:30:00-04:00", "Expense report ER-1031 · Theo Grant · $92.00", "Expense report ER-1031 from Theo Grant, $92.00, is waiting for your approval.", "/expenses/E-7001", "BOS-HBR", true),
  n("N-20", "policy-updated", "2026-10-12T15:20:00-04:00", "Card policy v3", "Card policy v3 was saved by Amanda Yeung. Sentence 5 now reads $75 per person.", "/card/policies", null, true),
  ...(MIDTOWN_WAITING ? [n("N-21", "bill-approval", `${MIDTOWN_WAITING.receivedAt.slice(0, 10)}T10:05:00-04:00`, `${vendorName(MIDTOWN_WAITING.vendorId)} ${MIDTOWN_WAITING.invoiceNumber} · ${usd(MIDTOWN_WAITING.total)} · Hotelify Midtown`, `${vendorName(MIDTOWN_WAITING.vendorId)} ${MIDTOWN_WAITING.invoiceNumber} for ${usd(MIDTOWN_WAITING.total)} at Hotelify Midtown is waiting for your approval.`, `/billpay/bills/${MIDTOWN_WAITING.id}`, "NYC-MID", true)] : []),
  n("N-22", "sage-pending", "2026-10-14T13:30:00-04:00", "5 journal lines pending · 1 hour 12 minutes", "5 journal lines have waited 1 hour 12 minutes to post to Sage Intacct.", "/accounting", null, true),
  n("N-23", "card-posted", "2026-10-13T03:05:00-04:00", "Lighthouse · $4,850.00 · Portfolio · 12 properties", "Lighthouse, $4,850.00 posted to the Lighthouse virtual card. Receipt from vendor email.", "/card/cards/VC-LIGHTHOUSE", null, true),
  n("N-24", "security", "2026-10-13T07:58:00-04:00", "New sign-in · Chrome on macOS · New York, NY", "New sign-in to ΛTMOS from Chrome on macOS in New York, NY.", "/settings?tab=security", null, true),
  n("N-25", "bill-approval", "2026-10-13T11:40:00-04:00", "Lather and Co. Amenities LA-7781 · $7,935.60 · Hotelify Union Square", "Lather and Co. Amenities LA-7781 for $7,935.60 at Hotelify Union Square is waiting for your approval. Vendor bank details changed.", "/billpay/bills/B-1010", "SFO-UNS"),
  n("N-26", "recurring-price-change", "2026-10-01T04:20:00-04:00", "Oracle Hospitality · $2,400.00 → $2,640.00 · Hotelify Midtown", "Oracle Hospitality charged $2,640.00 on Oct 1. The charge before was $2,400.00 on Sep 1. The charge was declined over the card's per-charge cap.", "/expenses/recurring?item=RI-VC-OP-NYC-MID", "NYC-MID"),
  n("N-27", "recurring-missed", "2026-10-14T06:00:00-04:00", "Zoom · expected Oct 8 · $479.60", `Zoom was expected to charge $479.60 on Oct 8 to virtual card •••• ${CARDS.find((c) => c.id === "VC-ZOOM")?.last4}. No charge has arrived.`, "/expenses/recurring?item=RI-VC-ZOOM", null),
  ...(COLLECTED ? [n("N-28", "card-items-needed", lastAt(COLLECTED), `${COLLECTED.subject.merchant} · ${usd(COLLECTED.subject.amount)} · ${COLLECTED.subject.personName}`, `ΛTMOS collected the receipt from ${COLLECTED.subject.personName} for ${COLLECTED.subject.merchant}, ${usd(COLLECTED.subject.amount)}. Received and matched ${formatAgentDay(lastAt(COLLECTED))}.`, `/card/transactions?txn=${COLLECTED.subject.id}`, COLLECTED.subject.propertyCode === "GROUP" ? null : (COLLECTED.subject.propertyCode as PropertyCode))] : []),
  ...(CHASING ? [n("N-29", "card-items-needed", lastAt(CHASING), `${CHASING.subject.merchant} · ${usd(CHASING.subject.amount)} · ${CHASING.subject.personName}`, `ΛTMOS reminded ${CHASING.subject.personName} about the ${CHASING.subject.merchant} receipt, ${usd(CHASING.subject.amount)}. Waiting on reply.`, `/card/transactions?txn=${CHASING.subject.id}`, CHASING.subject.propertyCode === "GROUP" ? null : (CHASING.subject.propertyCode as PropertyCode), true)] : []),
];

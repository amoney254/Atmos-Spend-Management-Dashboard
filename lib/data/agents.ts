import { PROPERTIES } from "@/lib/seed/properties";
import { USERS } from "@/lib/seed/users";
import { SEED_NOW } from "@/lib/seed/now";
import type { CardTransaction, Expense } from "@/lib/types";

// Atmos agents. The receipt agent asks the cardholder for a receipt when a
// charge posts, reminds them after 24 and 72 hours on another channel, and
// lets their manager know after 5 days. Most receipts arrive after one
// reminder. Everything here is pure and derived from SEED_NOW.

export type AgentChannel = "sms" | "email" | "slack" | "teams";
export const CHANNEL_LABEL: Record<AgentChannel, string> = { sms: "Text", email: "Email", slack: "Slack", teams: "Microsoft Teams" };
const CHANNEL_VERB: Record<AgentChannel, [string, string]> = { sms: ["texted", ""], email: ["emailed", ""], slack: ["messaged", " on Slack"], teams: ["messaged", " on Teams"] };
const CHANNEL_ON: Record<AgentChannel, string> = { sms: "by text", email: "by email", slack: "on Slack", teams: "on Teams" };

export type AgentMode = "autonomous" | "fixed";
export type AgentTone = "warm" | "neutral" | "firm";

export type FollowUpSettings = {
  /** Autonomous (default): the agent decides when, where and how often, within the guardrails. Fixed: the cadence below. */
  mode: AgentMode;
  channels: Record<AgentChannel, boolean>;
  /** Autonomous guardrails. */
  maxPerWeek: number;
  tone: AgentTone;
  escalateTo: "manager" | "finance";
  tellBeforeEscalating: boolean;
  firstReminderHours: number;
  secondReminderHours: number;
  escalateAfterDays: number;
  /** Local times; nothing is sent between start and end. */
  quietHours: { enabled: boolean; start: number; end: number };
  escalate: boolean;
};

export const DEFAULT_FOLLOWUP_SETTINGS: FollowUpSettings = {
  mode: "autonomous",
  channels: { sms: true, email: true, slack: true, teams: true },
  maxPerWeek: 3,
  tone: "warm",
  escalateTo: "manager",
  tellBeforeEscalating: true,
  firstReminderHours: 24,
  secondReminderHours: 72,
  escalateAfterDays: 5,
  quietHours: { enabled: true, start: 21, end: 7 },
  escalate: true,
};

export type FollowUpEventKind = "request" | "reminder" | "escalated" | "received" | "nudge" | "paused" | "reply" | "told" | "stopped";
/** One step in a timeline. `why` is a short factual reason for the decision. */
export type FollowUpEvent = { kind: FollowUpEventKind; at: string; channel?: AgentChannel; label: string; message?: string; why?: string };
/** What the agent will do next, if anything. */
export type NextStep = { at: string; channel?: AgentChannel; label: string; why?: string };
/** What is missing on a charge: the agent asks for exactly these. */
export type Ask = "receipt" | "memo" | "attendees";

export type FollowUpSubject = { kind: "txn" | "expense"; id: string; personId: string; personName: string; merchant: string; amount: number; postedAt: string; propertyCode: string; asks?: Ask[] };

export type FollowUp = { subject: FollowUpSubject; events: FollowUpEvent[]; status: "waiting" | "received" | "paused"; receivedAt?: string; manager: string; mode?: AgentMode; next?: NextStep; via?: "message" | "forwarded"; messages?: number };

const HOUR = 3_600_000;

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** New York hour of an instant. */
export function localHour(ms: number): number {
  return Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23" }).format(ms));
}

/** Push a send time out of quiet hours to the next morning. */
export function outsideQuietHours(ms: number, q: FollowUpSettings["quietHours"]): number {
  if (!q.enabled) return ms;
  let t = ms;
  for (let i = 0; i < 12; i++) {
    const h = localHour(t);
    const quiet = q.start > q.end ? h >= q.start || h < q.end : h >= q.start && h < q.end;
    if (!quiet) return t;
    t = Math.floor(t / HOUR) * HOUR + HOUR;
  }
  return t;
}

export function formatAgentDay(iso: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" }).format(new Date(iso));
}
export function formatAgentTime(iso: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}

const CHANNELS: AgentChannel[] = ["sms", "slack", "email", "teams"];

/** Each person's usual channel, and a second for reminders. */
export function channelsFor(personId: string, settings: FollowUpSettings = DEFAULT_FOLLOWUP_SETTINGS): [AgentChannel, AgentChannel] {
  const on = CHANNELS.filter((c) => settings.channels[c]);
  const list = on.length ? on : ["email" as AgentChannel];
  const first = list[hash(personId) % list.length];
  const second = list.length > 1 ? list[(list.indexOf(first) + 1) % list.length] : first;
  return [first, second];
}

export function managerFor(personId: string, propertyCode: string): string {
  const p = PROPERTIES.find((x) => x.code === propertyCode);
  const gm = p ? USERS.find((u) => u.id === p.gmUserId) : undefined;
  if (!gm || gm.id === personId) return "Amanda Yeung";
  return gm.name;
}

const first = (name: string) => name.replace(/^Chef\s+/, "").split(" ")[0];
const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * When an agent-collected receipt arrived, or null if it hasn't. Most come
 * in after one reminder, some before it and a few after the second.
 */
export function receiptArrival(subject: FollowUpSubject, received: boolean, settings: FollowUpSettings = DEFAULT_FOLLOWUP_SETTINGS): number | null {
  if (!received) return null;
  const posted = Date.parse(subject.postedAt);
  const h = hash(subject.id) % 10;
  const offset = h < 3 ? 2 + (hash(subject.id + "a") % 6) : h < 9 ? settings.firstReminderHours + 1 + (hash(subject.id + "b") % 10) : settings.secondReminderHours + 2 + (hash(subject.id + "c") % 6);
  return posted + offset * HOUR;
}

/** The follow-up timeline for one charge or expense, up to `now`. */
export function buildFollowUp(subject: FollowUpSubject, opts: { received: boolean; now?: number; settings?: FollowUpSettings; paused?: boolean; nudges?: string[] }): FollowUp {
  const settings = opts.settings ?? DEFAULT_FOLLOWUP_SETTINGS;
  const now = opts.now ?? SEED_NOW.getTime();
  const posted = Date.parse(subject.postedAt);
  const [c1, c2] = channelsFor(subject.personId, settings);
  let arrival = receiptArrival(subject, opts.received, settings);
  // A receipt already on file arrived before now, whatever the usual pattern says.
  if (arrival !== null && arrival > now) arrival = Math.max(posted + HOUR, now - 20 * 60_000);
  const until = Math.min(now, arrival ?? Infinity);
  const manager = managerFor(subject.personId, subject.propertyCode);
  const name = subject.personName;
  const what = `${subject.merchant}, ${usd(subject.amount)} on ${formatAgentDay(subject.postedAt)}`;
  const events: FollowUpEvent[] = [];
  const at = (ms: number) => new Date(ms).toISOString();

  const req = outsideQuietHours(posted + 10 * 60_000, settings.quietHours);
  if (req <= until) {
    events.push({ kind: "request", at: at(req), channel: c1, label: `ΛTMOS ${CHANNEL_VERB[c1][0]} ${name}${CHANNEL_VERB[c1][1]}`, message: `Hi ${first(name)}, it's ΛTMOS. Could you send the receipt for ${what}? A photo is fine. Just reply here.` });
  }
  const r1 = outsideQuietHours(posted + settings.firstReminderHours * HOUR, settings.quietHours);
  if (r1 <= until && !opts.paused) events.push({ kind: "reminder", at: at(r1), channel: c2, label: `Reminder ${CHANNEL_ON[c2]}`, message: `Quick reminder about the ${subject.merchant} receipt for ${usd(subject.amount)}. Reply with a photo and it's done.` });
  const r2 = outsideQuietHours(posted + settings.secondReminderHours * HOUR, settings.quietHours);
  if (r2 <= until && !opts.paused) events.push({ kind: "reminder", at: at(r2), channel: c1, label: `Reminder ${CHANNEL_ON[c1]}`, message: `Still need the ${subject.merchant} receipt from ${formatAgentDay(subject.postedAt)}. Reply with a photo, or let me know if it's lost.` });
  const esc = outsideQuietHours(posted + settings.escalateAfterDays * 24 * HOUR, settings.quietHours);
  if (settings.escalate && esc <= until && !opts.paused) events.push({ kind: "escalated", at: at(esc), channel: "email", label: `Let ${manager} know`, message: `${name}'s receipt for ${what} is still open after ${settings.escalateAfterDays} days.` });
  for (const n of opts.nudges ?? []) events.push({ kind: "nudge", at: n, channel: c1, label: `Nudged ${CHANNEL_ON[c1]}`, message: `Hi ${first(name)}, one more nudge on the ${subject.merchant} receipt for ${usd(subject.amount)}.` });
  if (arrival !== null && arrival <= now) events.push({ kind: "received", at: at(arrival), label: "Receipt received and matched" });
  events.sort((a, b) => a.at.localeCompare(b.at));
  for (const e of events) if (e.kind !== "received" && e.kind !== "nudge") e.why = "On schedule";
  const status = arrival !== null && arrival <= now ? "received" : opts.paused ? "paused" : "waiting";
  const messages = events.filter((e) => e.kind === "request" || e.kind === "reminder" || e.kind === "nudge").length;
  return { subject, events, status, receivedAt: arrival !== null && arrival <= now ? at(arrival) : undefined, manager, mode: "fixed", messages, via: "message" };
}

export function txnSubject(t: CardTransaction): FollowUpSubject {
  const asks: Ask[] = ["receipt"];
  if (t.memoRequired && !t.memo) asks.push(t.category === "Meals with guests" ? "attendees" : "memo");
  return { kind: "txn", id: t.id, personId: t.cardholderId, personName: t.cardholderName, merchant: t.merchant, amount: t.amount, postedAt: `${t.date}T${t.time}:00-04:00`, propertyCode: t.propertyCode, asks };
}

export function expenseSubject(e: Expense): FollowUpSubject {
  return { kind: "expense", id: e.id, personId: e.employeeId, personName: e.employeeName, merchant: e.merchant, amount: e.amount, postedAt: `${e.date}T12:00:00-04:00`, propertyCode: e.propertyCode };
}

/** Charges the receipt agent works on: receipts required, not virtual cards, in the last 30 days. */
export function receiptAgentTxns(txns: CardTransaction[], today: string): CardTransaction[] {
  const since = new Date(Date.parse(`${today}T00:00:00Z`) - 30 * 24 * HOUR).toISOString().slice(0, 10);
  return txns.filter((t) => t.status !== "declined" && t.receiptRequired && !t.cardId.startsWith("VC-") && t.date >= since && t.date <= today && (!t.receipt || hash(`${t.id}:agent`) % 100 < 8));
}

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Month counts for the receipt agent. */
export function receiptAgentStats(followUps: FollowUp[], monthPrefix: string) {
  const collected = followUps.filter((f) => f.status === "received" && f.receivedAt && new Date(f.receivedAt).toISOString().slice(0, 7) === monthPrefix);
  const hours = collected.map((f) => (Date.parse(f.receivedAt!) - Date.parse(f.subject.postedAt)) / HOUR);
  const afterOneReminder = collected.filter((f) => f.events.filter((e) => e.kind === "reminder").length <= 1).length;
  const messaged = collected.filter((f) => f.via !== "forwarded");
  const messagesPerReceipt = messaged.length ? messaged.reduce((n, f) => n + (f.messages ?? f.events.filter((e) => e.kind === "request" || e.kind === "reminder").length), 0) / messaged.length : null;
  // No human involved: nobody nudged by hand and no one else was asked.
  const noHuman = collected.filter((f) => !f.events.some((e) => e.kind === "nudge" || e.kind === "escalated")).length;
  const forwarded = collected.filter((f) => f.via === "forwarded").length;
  return { collected: collected.length, waiting: followUps.filter((f) => f.status === "waiting").length, paused: followUps.filter((f) => f.status === "paused").length, medianHours: median(hours), afterOneReminder, messagesPerReceipt, noHumanShare: collected.length ? noHuman / collected.length : null, forwarded };
}

export function formatHours(h: number | null): string {
  if (h === null) return "—";
  if (h < 1) return "Under 1 hour";
  if (h < 48) return `${Math.round(h)} hours`;
  return `${Math.round(h / 24)} days`;
}

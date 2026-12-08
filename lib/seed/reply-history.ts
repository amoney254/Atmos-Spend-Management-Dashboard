import type { AgentChannel } from "@/lib/data/agents";

// Each person's reply history, as the receipt agent has learned it: the
// channel they answer fastest on, a second channel, the hours they usually
// reply in, and how long a reply usually takes. Deterministic from the id.

export type ReplyProfile = {
  personId: string;
  /** Fastest-replied channel first. */
  channels: AgentChannel[];
  /** Local hours (New York) they usually reply in, [from, to). */
  replyHours: [number, number];
  /** Typical minutes from message to reply on their fastest channel. */
  replyMinutes: number;
};

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

const ORDERS: AgentChannel[][] = [
  ["slack", "sms", "email", "teams"],
  ["sms", "email", "slack", "teams"],
  ["teams", "email", "sms", "slack"],
  ["email", "sms", "teams", "slack"],
  ["slack", "email", "sms", "teams"],
  ["sms", "slack", "teams", "email"],
];
const WINDOWS: [number, number][] = [[8, 10], [9, 12], [11, 14], [13, 16], [15, 18], [7, 9]];

export function replyProfile(personId: string): ReplyProfile {
  const h = hash(personId);
  return { personId, channels: ORDERS[h % ORDERS.length], replyHours: WINDOWS[(h >>> 3) % WINDOWS.length], replyMinutes: 12 + ((h >>> 7) % 40) };
}

export type Scenario =
  /** A photo comes back after the first message (most). */
  | "first-message"
  /** No answer on the first channel; a reply after switching. */
  | "after-switch"
  /** The receipt was forwarded to the receipt address; no message needed. */
  | "forwarded"
  /** "I'll send it tonight", then it arrives that evening. */
  | "tonight"
  /** No reply near statement close: tell the cardholder, then the manager. At most one. */
  | "escalate"
  /** Still open. */
  | "waiting";

export type ScenarioInput = { id: string; postedAt: string; received: boolean };

/**
 * One scenario per item: most resolve after the first message, a few come in
 * by forwarding or after a channel switch, exactly one is "I'll send it
 * tonight" (the latest eligible charge from the past week), and at most one is
 * a gentle escalation two days before the previous statement closed.
 */
export function assignScenarios(items: ScenarioInput[], todayIso: string): Map<string, Scenario> {
  const out = new Map<string, Scenario>();
  const today = Date.parse(`${todayIso}T00:00:00-04:00`);
  for (const i of items) {
    if (!i.received) {
      out.set(i.id, "waiting");
      continue;
    }
    const h = hash(i.id) % 20;
    out.set(i.id, h < 1 ? "forwarded" : h >= 18 ? "after-switch" : "first-message");
  }
  const received = items.filter((i) => i.received && out.get(i.id) === "first-message");
  const lastWeek = received.filter((i) => Date.parse(i.postedAt) >= today - 7 * 86_400_000 && Date.parse(i.postedAt) < today - 86_400_000).sort((a, b) => b.postedAt.localeCompare(a.postedAt));
  if (lastWeek[0]) out.set(lastWeek[0].id, "tonight");
  // Previous statement closed on the last day of last month; escalate an item posted early in its final fortnight.
  const d = new Date(today);
  const prevClose = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 0, 12);
  const candidates = received.filter((i) => out.get(i.id) === "first-message" && Date.parse(i.postedAt) >= prevClose - 12 * 86_400_000 && Date.parse(i.postedAt) <= prevClose - 6 * 86_400_000).sort((a, b) => hash(a.id) - hash(b.id));
  if (candidates[0]) out.set(candidates[0].id, "escalate");
  return out;
}

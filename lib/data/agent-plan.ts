import { DEFAULT_FOLLOWUP_SETTINGS, buildFollowUp, expenseSubject, receiptAgentTxns, txnSubject, type FollowUp, type FollowUpSettings, type FollowUpSubject } from "./agents";
import { planPerson, type AgentItem } from "@/lib/logic/receipt-agent";
import { assignScenarios, replyProfile } from "@/lib/seed/reply-history";
import { CARD_POLICY_TEXT } from "@/lib/seed/policies";
import { SEED_NOW, TODAY } from "@/lib/seed/now";
import type { CardTransaction, Expense, PropertyOwner } from "@/lib/types";
import { DEMO_BOUNDS, boundsFor, type BoundsState } from "@/lib/logic/receipt-bounds";
import { PROPERTIES } from "@/lib/seed/properties";

/** The receipt threshold, read from the card policy ("Every purchase over $75 needs an itemized receipt"). */
export const RECEIPT_THRESHOLD: number = (() => {
  const m = CARD_POLICY_TEXT.match(/over \$(\d+(?:\.\d+)?)[^.]*receipt/i);
  return m ? Number(m[1]) : 75;
})();
export const RECEIPT_POLICY_SENTENCE = CARD_POLICY_TEXT.split("\n").find((l) => /receipt/i.test(l))?.replace(/^\d+\.\s*/, "") ?? "";

/** Out-of-pocket expenses the agent chases: submitted in the last two weeks (older ones go through expense approval). */
const RECENT_FROM = new Date(Date.parse(`${TODAY}T00:00:00Z`) - 14 * 86_400_000).toISOString().slice(0, 10);

export type PlanOptions = { settings?: FollowUpSettings; paused?: string[]; nudges?: Record<string, string[]>; enabled?: boolean; now?: number; bounds?: BoundsState };

/**
 * Every receipt follow-up for the card charges and out-of-pocket expenses the
 * agent works on, planned autonomously (default) or on the fixed schedule.
 */
export function planFollowUps(txns: CardTransaction[], expenses: Expense[], opts: PlanOptions = {}): FollowUp[] {
  const settings = opts.settings ?? DEFAULT_FOLLOWUP_SETTINGS;
  const now = opts.now ?? SEED_NOW.getTime();
  const paused = new Set(opts.paused ?? []);
  const nudges = opts.nudges ?? {};
  const subjects: { s: FollowUpSubject; received: boolean }[] = [
    ...receiptAgentTxns(txns, TODAY).map((t) => ({ s: txnSubject(t), received: t.receipt })),
    ...expenses.filter((e) => e.source === "out-of-pocket" && e.receipt === "missing" && e.approvalStatus === "submitted" && e.date >= RECENT_FROM).map((e) => ({ s: expenseSubject(e), received: false })),
  ];

  if (settings.mode === "fixed") {
    return subjects.map(({ s, received }) => buildFollowUp(s, { received, settings, now, paused: paused.has(s.id) || opts.enabled === false, nudges: nudges[s.id] }));
  }

  const scenarios = assignScenarios(subjects.map(({ s, received }) => ({ id: s.id, postedAt: s.postedAt, received })), TODAY);
  const byPerson = new Map<string, AgentItem[]>();
  for (const { s, received } of subjects) byPerson.set(s.personId, [...(byPerson.get(s.personId) ?? []), { ...s, received, scenario: scenarios.get(s.id) ?? "waiting" }]);
  const out: FollowUp[] = [];
  for (const [personId, items] of byPerson) {
    const code = items[0].propertyCode;
    const bounds = boundsFor(opts.bounds ?? DEMO_BOUNDS, code as PropertyOwner);
    const propertyLabel = PROPERTIES.find((p) => p.code === code)?.shortName ?? "Group";
    for (const f of planPerson(items, { now, settings, profile: replyProfile(personId), receiptThreshold: RECEIPT_THRESHOLD, bounds, propertyLabel })) {
      const id = f.subject.id;
      if (f.status === "waiting" && (paused.has(id) || opts.enabled === false)) {
        out.push({ ...f, status: "paused", next: undefined });
        continue;
      }
      const extra = (nudges[id] ?? []).map((at) => ({ kind: "nudge" as const, at, channel: f.events.find((e) => e.channel)?.channel, label: "Nudged now", why: "Sent by hand" }));
      out.push(extra.length ? { ...f, events: [...f.events, ...extra].sort((a, b) => a.at.localeCompare(b.at)) } : f);
    }
  }
  return out;
}

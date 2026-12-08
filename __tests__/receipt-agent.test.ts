import { describe, expect, it } from "vitest";
import { DEFAULT_FOLLOWUP_SETTINGS, localHour, type FollowUpSettings } from "@/lib/data/agents";
import { batch, channelOrder, composeMessage, planPerson, policyNeedsReceipt, sendTime, shouldEscalate, statementClose, switchAfter, type AgentItem } from "@/lib/logic/receipt-agent";
import { planFollowUps } from "@/lib/data/agent-plan";
import { DEFAULT_BOUNDS, DEMO_BOUNDS, boundsFor, type HotelBounds } from "@/lib/logic/receipt-bounds";
import type { ReplyProfile } from "@/lib/seed/reply-history";
import { CARD_TRANSACTIONS } from "@/lib/seed/card";
import { EXPENSES } from "@/lib/seed/expenses";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const S: FollowUpSettings = DEFAULT_FOLLOWUP_SETTINGS;
const maria: ReplyProfile = { personId: "p-maria", channels: ["slack", "sms", "email", "teams"], replyHours: [9, 12], replyMinutes: 20 };
const item = (p: Partial<AgentItem>): AgentItem => ({ kind: "txn", id: "T-1", personId: "p-maria", personName: "Maria Lopez", merchant: "Home Depot Pro", amount: 412.18, postedAt: "2026-10-13T02:00:00-04:00", propertyCode: "NYC-MID", asks: ["receipt"], received: false, scenario: "waiting", ...p });
const ctx = (now: string, settings: FollowUpSettings = S) => ({ now: Date.parse(now), settings, profile: maria, receiptThreshold: 75 });

describe("when to send", () => {
  it("waits from a 2am charge until the hours the person usually replies", () => {
    const t = sendTime(Date.parse("2026-10-13T02:10:00-04:00"), maria, S);
    expect(localHour(t)).toBe(9);
    expect(new Date(t).toISOString()).toBe(new Date("2026-10-13T09:10:00-04:00").toISOString());
  });
  it("never sends in quiet hours, even if the person replies then", () => {
    const night: ReplyProfile = { ...maria, replyHours: [22, 24] };
    // Their usual hours fall in quiet hours, so the agent sends at the nearest allowed time instead.
    const t = sendTime(Date.parse("2026-10-13T20:00:00-04:00"), night, S);
    const h = localHour(t);
    expect(h >= 21 || h < 7).toBe(false);
    const withoutQuiet = sendTime(Date.parse("2026-10-13T20:00:00-04:00"), night, { ...S, quietHours: { ...S.quietHours, enabled: false } });
    expect(localHour(withoutQuiet)).toBe(22);
  });
  it("the timeline says why it waited", () => {
    const [f] = planPerson([item({})], ctx("2026-10-13T10:00:00-04:00"));
    expect(f.events[0].why).toBe("Waited until 9:10 AM — Maria usually replies on Slack mid-morning");
  });
  it("plans the next step for later today when the send time is still ahead", () => {
    const [f] = planPerson([item({})], ctx("2026-10-13T06:00:00-04:00"));
    expect(f.events).toEqual([]);
    expect(f.next).toMatchObject({ channel: "slack", why: "Waiting until 9:10 AM — Maria usually replies on Slack mid-morning" });
    expect(f.next?.label).toMatch(/^Slack · Tue 9:10/);
  });
});

describe("which channel", () => {
  it("uses the fastest-replied channel the guardrails allow", () => {
    expect(channelOrder(maria, S)[0]).toBe("slack");
    expect(channelOrder(maria, { ...S, channels: { ...S.channels, slack: false } })[0]).toBe("sms");
  });
  it("switches channel when a message goes unanswered", () => {
    const [f] = planPerson([item({})], ctx("2026-10-15T12:00:00-04:00"));
    const sw = f.events.find((e) => e.label.startsWith("Switched"));
    expect(sw).toMatchObject({ label: "Switched to text", channel: "sms" });
    expect(sw?.why).toBe("No reply on Slack since Tuesday");
  });
});

describe("batching and what to ask", () => {
  it("sends one message listing every receipt still open at the send time", () => {
    const items = [item({ id: "T-1" }), item({ id: "T-2", merchant: "Sysco", amount: 980, postedAt: "2026-10-13T03:00:00-04:00" }), item({ id: "T-3", merchant: "Uline", amount: 120, postedAt: "2026-10-13T05:30:00-04:00" })];
    expect(batch(items, maria, S)).toHaveLength(1);
    const plans = planPerson(items, ctx("2026-10-13T10:00:00-04:00"));
    for (const p of plans) expect(p.events[0]).toMatchObject({ why: "One message for 3 receipts" });
    expect(plans[0].events[0].message).toContain("Sysco, $980.00 on Oct 13");
  });
  it("asks for exactly what's missing", () => {
    expect(composeMessage("Maria Lopez", [item({ asks: ["receipt", "attendees"], merchant: "Marlowe's", amount: 412 })], "neutral")).toBe("Hi Maria, please send the receipt and who attended for Marlowe's, $412.00 on Oct 13. Reply with a photo.");
    expect(composeMessage("Maria Lopez", [item({ asks: ["receipt", "memo"] })], "warm")).toContain("the receipt and a short memo for Home Depot Pro, $412.18 on Oct 13");
    expect(composeMessage("Maria Lopez", [item({})], "firm")).toMatch(/^Maria, the receipt for Home Depot Pro/);
  });
});

describe("reading replies", () => {
  it("matches a photo to the right charge", () => {
    const [f] = planPerson([item({ received: true, scenario: "first-message" })], ctx("2026-10-14T12:00:00-04:00"));
    expect(f.status).toBe("received");
    expect(f.events.at(-1)).toMatchObject({ label: "Receipt received and matched", why: "Photo matched Home Depot Pro, $412.18, Oct 13" });
    expect(f.messages).toBe(1);
  });
  it("follows up at the time the person gave", () => {
    const [f] = planPerson([item({ received: true, scenario: "tonight" })], ctx("2026-10-14T12:00:00-04:00"));
    expect(f.events.map((e) => e.kind)).toEqual(["request", "reply", "reminder", "received"]);
    expect(f.events[1].label).toBe("Maria replied: “I'll send it tonight”");
    expect(localHour(Date.parse(f.events[2].at))).toBe(20);
  });
  it("matches a forwarded email receipt with no message", () => {
    const [f] = planPerson([item({ received: true, scenario: "forwarded" })], ctx("2026-10-14T12:00:00-04:00"));
    expect(f).toMatchObject({ via: "forwarded", messages: 0, status: "received" });
    expect(f.events[0].label).toBe("Receipt matched from a forwarded email");
  });
});

describe("urgency, escalation and stopping", () => {
  it("waits less before switching near statement close and for larger amounts", () => {
    const posted = Date.parse("2026-10-13T09:00:00-04:00");
    expect(switchAfter(400, posted, posted).wait).toBe(DAY);
    expect(switchAfter(1500, posted, posted)).toMatchObject({ wait: 8 * HOUR, why: "over $1,000.00, $1,500.00" });
    const late = Date.parse("2026-10-28T09:00:00-04:00");
    expect(switchAfter(400, late, late)).toMatchObject({ wait: 6 * HOUR, why: "statement closes in 4 days" });
    expect(switchAfter(400, late, late, DEFAULT_BOUNDS, "Strict at Midtown").why).toBe("Strict at Midtown · statement closes in 4 days");
  });
  it("escalates only near close after several unanswered messages", () => {
    expect(shouldEscalate(3, 2 * DAY, S)).toBe(true);
    expect(shouldEscalate(2, 2 * DAY, S)).toBe(false);
    expect(shouldEscalate(4, 6 * DAY, S)).toBe(false);
  });
  it("tells the cardholder before escalating, two days or so before close", () => {
    const [f] = planPerson([item({ postedAt: "2026-09-20T10:00:00-04:00", received: true, scenario: "escalate" })], ctx("2026-10-02T12:00:00-04:00"));
    const told = f.events.findIndex((e) => e.kind === "told");
    const esc = f.events.findIndex((e) => e.kind === "escalated");
    expect(told).toBeGreaterThan(-1);
    expect(esc).toBe(told + 1);
    expect(f.events[esc].why).toBe("Statement closes Sep 30 · Maria was told first");
    expect((statementClose(Date.parse("2026-09-20T10:00:00-04:00")) - Date.parse(f.events[told].at)) / DAY).toBeGreaterThan(1.5);
  });
  it("stops when policy doesn't need a receipt, and once the item arrives", () => {
    expect(policyNeedsReceipt(60, 75)).toBe(false);
    const [small] = planPerson([item({ amount: 60 })], ctx("2026-10-14T12:00:00-04:00"));
    expect(small.events[0]).toMatchObject({ kind: "stopped", why: "Policy asks for receipts over $75.00" });
    const [done] = planPerson([item({ received: true, scenario: "first-message" })], ctx("2026-10-20T12:00:00-04:00"));
    expect(done.events.at(-1)?.kind).toBe("received");
    expect(done.next).toBeUndefined();
  });
  it("keeps to the weekly message limit", () => {
    const [f] = planPerson([item({})], ctx("2026-10-26T12:00:00-04:00", { ...S, maxPerWeek: 2 }));
    const sent = f.events.filter((e) => e.kind === "request" || e.kind === "reminder").map((e) => Date.parse(e.at));
    for (const t of sent) expect(sent.filter((x) => x > t - 7 * DAY && x <= t).length).toBeLessThanOrEqual(2);
  });
});

describe("autonomous vs fixed schedule", () => {
  it("autonomous is the default; fixed uses the old cadence and says so", () => {
    expect(S.mode).toBe("autonomous");
    const auto = planFollowUps(CARD_TRANSACTIONS, EXPENSES);
    const fixed = planFollowUps(CARD_TRANSACTIONS, EXPENSES, { settings: { ...S, mode: "fixed" } });
    expect(auto.every((f) => f.mode === "autonomous")).toBe(true);
    expect(fixed.every((f) => f.mode === "fixed")).toBe(true);
    for (const f of fixed) for (const e of f.events) if (e.kind !== "received") expect(e.why).toBe("On schedule");
    expect(auto.some((f) => f.events.some((e) => e.why === "On schedule"))).toBe(false);
  });
  it("seeded timelines are varied and calm", () => {
    const f = planFollowUps(CARD_TRANSACTIONS, EXPENSES);
    const received = f.filter((x) => x.status === "received");
    const afterOne = received.filter((x) => x.via === "message" && x.messages === 1).length;
    expect(afterOne / received.length).toBeGreaterThan(0.6);
    expect(f.filter((x) => x.events.some((e) => e.kind === "reply")).length).toBe(1);
    expect(f.filter((x) => x.events.some((e) => e.kind === "escalated")).length).toBeLessThanOrEqual(1);
    expect(f.filter((x) => x.via === "forwarded").length).toBeGreaterThan(0);
    expect(f.some((x) => x.events.some((e) => e.why?.startsWith("One message for")))).toBe(true);
    for (const x of f) for (const e of x.events) expect(e.why ?? "").not.toMatch(/suggest|recommend|you should/i);
  });
});

describe("each hotel's bounds (Update 5 §3)", () => {
  const withBounds = (now: string, b: Partial<HotelBounds>, label = "Midtown") => ({ ...ctx(now), bounds: { ...DEFAULT_BOUNDS, ...b }, propertyLabel: label });
  const posted = "2026-10-05T02:00:00-04:00"; // a 2am charge, well before close
  const open = item({ postedAt: posted, amount: 412.18 });

  it("Strict asks the same day, outside quiet hours, and says why", () => {
    const [f] = planPerson([open], withBounds("2026-10-05T23:00:00-04:00", { leniency: "strict" }));
    const first = f.events.find((e) => e.kind === "request")!;
    expect(localHour(Date.parse(first.at))).toBe(7); // quiet hours end at 7am; Maria usually replies from 9
    expect(first.why).toBe("Strict at Midtown · asks the same day");
  });

  it("Relaxed waits past the person's usual reply window", () => {
    const [f] = planPerson([open], withBounds("2026-10-07T23:00:00-04:00", { leniency: "relaxed" }, "King Street"));
    const first = f.events.find((e) => e.kind === "request")!;
    expect(Date.parse(first.at)).toBeGreaterThan(Date.parse("2026-10-05T23:59:00-04:00"));
    expect(first.why).toBe("Relaxed at King Street · waited past Maria's usual reply window");
  });

  it("keeps messages inside each leniency's weekly limit", () => {
    const count = (b: Partial<HotelBounds>) => {
      const [f] = planPerson([open], withBounds("2026-10-12T08:00:00-04:00", b));
      const week = f.events.filter((e) => (e.kind === "request" || e.kind === "reminder") && Date.parse(e.at) > Date.parse("2026-10-12T08:00:00-04:00") - 7 * DAY);
      return week.length;
    };
    expect(count({ leniency: "relaxed" })).toBeLessThanOrEqual(2);
    expect(count({ leniency: "balanced" })).toBeLessThanOrEqual(S.maxPerWeek);
    expect(count({ leniency: "strict" })).toBeGreaterThan(count({ leniency: "relaxed" }));
    expect(count({ leniency: "strict" })).toBeLessThanOrEqual(7);
  });

  it("Strict reminds daily and cites the bound with the days to close", () => {
    const [f] = planPerson([item({ postedAt: "2026-10-25T10:00:00-04:00" })], withBounds("2026-10-29T20:00:00-04:00", { leniency: "strict" }));
    const reminders = f.events.filter((e) => e.kind === "reminder");
    expect(reminders.length).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < reminders.length; i++) expect(Date.parse(reminders[i].at) - Date.parse(reminders[i - 1].at)).toBeLessThanOrEqual(DAY + HOUR);
    expect(reminders.at(-1)!.why).toMatch(/^Strict at Midtown · statement closes in \d+ days?$/);
  });

  it("speeds up within the hotel's speed-up days and above its amount", () => {
    const sent = Date.parse("2026-10-24T09:00:00-04:00"); // 7 days before close
    expect(switchAfter(400, sent, sent, { ...DEFAULT_BOUNDS, speedUpDays: 5 }).wait).toBe(DAY);
    expect(switchAfter(400, sent, sent, { ...DEFAULT_BOUNDS, speedUpDays: 8 }).wait).toBe(6 * HOUR);
    expect(switchAfter(600, sent, sent, { ...DEFAULT_BOUNDS, chaseAbove: 500 }).wait).toBe(8 * HOUR);
    expect(switchAfter(600, sent, sent, { ...DEFAULT_BOUNDS, chaseAbove: 1_000 }).wait).toBe(DAY);
  });

  it("escalates only inside each leniency's window", () => {
    expect(shouldEscalate(3, 2 * DAY, S, { ...DEFAULT_BOUNDS, leniency: "relaxed" })).toBe(true);
    expect(shouldEscalate(3, 2.4 * DAY, S, { ...DEFAULT_BOUNDS, leniency: "relaxed" })).toBe(false);
    expect(shouldEscalate(2, 4 * DAY, S, { ...DEFAULT_BOUNDS, leniency: "strict" })).toBe(true);
    expect(shouldEscalate(2, 4 * DAY, S, DEFAULT_BOUNDS)).toBe(false);
  });

  it("uses the hotel's escalation contact", () => {
    const [f] = planPerson([item({ postedAt: "2026-09-20T10:00:00-04:00", received: true, scenario: "escalate" })], withBounds("2026-10-02T12:00:00-04:00", { escalateTo: "finance" }));
    expect(f.events.find((e) => e.kind === "escalated")!.label).toBe("Let Amanda Yeung know");
  });

  it("the fixed schedule ignores leniency", () => {
    const fixed = { ...S, mode: "fixed" as const };
    const strict = planFollowUps(CARD_TRANSACTIONS, EXPENSES, { settings: fixed, bounds: { group: { ...DEFAULT_BOUNDS, leniency: "strict" }, byProperty: {} } });
    const relaxed = planFollowUps(CARD_TRANSACTIONS, EXPENSES, { settings: fixed, bounds: { group: { ...DEFAULT_BOUNDS, leniency: "relaxed" }, byProperty: {} } });
    expect(strict.map((f) => f.events.map((e) => e.at).join())).toEqual(relaxed.map((f) => f.events.map((e) => e.at).join()));
  });

  it("the demo has Midtown Strict and King Street Relaxed", () => {
    expect(boundsFor(DEMO_BOUNDS, "NYC-MID").leniency).toBe("strict");
    expect(boundsFor(DEMO_BOUNDS, "CHS-KNG").leniency).toBe("relaxed");
    expect(boundsFor(DEMO_BOUNDS, "SEA-PKE").leniency).toBe("balanced");
  });
});

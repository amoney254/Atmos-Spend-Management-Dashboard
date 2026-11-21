import { CHANNEL_LABEL, DEFAULT_FOLLOWUP_SETTINGS, formatAgentDay, formatAgentTime, localHour, managerFor, outsideQuietHours, type AgentChannel, type AgentTone, type Ask, type FollowUp, type FollowUpEvent, type FollowUpSettings, type FollowUpSubject, type NextStep } from "@/lib/data/agents";
import type { ReplyProfile, Scenario } from "@/lib/seed/reply-history";
import { DEFAULT_BOUNDS, LENIENCY_LABEL, leniencyRules, type HotelBounds } from "./receipt-bounds";

// The receipt agent in autonomous mode. Pure and deterministic: given a
// person's open items, their reply history, the guardrails and "now", it
// returns each item's timeline with a factual "why" on every step, and the
// next step it has planned. Rules:
//  - When: the first send time after the charge posts that is outside quiet
//    hours and inside the hours this person usually replies.
//  - Channel: the channel they reply on fastest (that the guardrails allow);
//    after no answer it switches to the next one.
//  - Batching: items still open at a send time go in one message.
//  - What: exactly what's missing (receipt, memo, or attendees for meals with
//    guests), with merchant, date and amount.
//  - Replies: a photo is matched by merchant, date and amount; "I'll send it
//    tonight" gets a follow-up at that time; forwarded receipts need no message.
//  - Urgency: the wait before switching shortens near statement close and for
//    larger amounts. Escalation only near close after several unanswered
//    messages, telling the cardholder first.
//  - Bounds: each hotel's leniency and urgency (lib/logic/receipt-bounds.ts)
//    set how soon it asks, how often, when it speeds up and when it escalates;
//    the why lines cite them ("Strict at Midtown · statement closes in 3 days").
//  - Stop: as soon as the item arrives, or if policy doesn't need it.

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

export type AgentItem = FollowUpSubject & { received: boolean; scenario: Scenario };
export type AgentContext = { now: number; settings?: FollowUpSettings; profile: ReplyProfile; receiptThreshold: number; firstName?: string; bounds?: HotelBounds; propertyLabel?: string };

const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const firstName = (name: string) => name.replace(/^Chef\s+/, "").split(" ")[0];
const iso = (ms: number) => new Date(ms).toISOString();
const ON: Record<AgentChannel, string> = { sms: "by text", email: "by email", slack: "on Slack", teams: "on Teams" };
const VERB: Record<AgentChannel, (n: string) => string> = { sms: (n) => `ΛTMOS texted ${n}`, email: (n) => `ΛTMOS emailed ${n}`, slack: (n) => `ΛTMOS messaged ${n} on Slack`, teams: (n) => `ΛTMOS messaged ${n} on Teams` };
const SWITCH: Record<AgentChannel, string> = { sms: "Switched to text", email: "Switched to email", slack: "Switched to Slack", teams: "Switched to Teams" };
const WEEKDAY = (ms: number) => new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "long" }).format(ms);
const SHORT_WEEKDAY = (ms: number) => new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short" }).format(ms);
const timeWord = (h: [number, number]) => (h[0] < 9 ? "early morning" : h[0] < 11 ? "mid-morning" : h[0] < 14 ? "around midday" : "mid-afternoon");

/** The statement closes on the last day of the charge's month. */
export function statementClose(postedMs: number): number {
  const d = new Date(postedMs);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0, 21, 0);
}

/** The allowed channels, fastest-replied first. */
export function channelOrder(profile: ReplyProfile, settings: FollowUpSettings): AgentChannel[] {
  const allowed = profile.channels.filter((c) => settings.channels[c]);
  return allowed.length ? allowed : ["email"];
}

/**
 * The first moment at or after `from` that is outside quiet hours and inside
 * the hours this person usually replies (at 10 minutes past the hour, so it
 * reads as chosen rather than scheduled).
 */
export function sendTime(from: number, profile: ReplyProfile, settings: FollowUpSettings): number {
  let t = from;
  for (let i = 0; i < 24 * 8; i++) {
    const h = localHour(t);
    const quiet = settings.quietHours.enabled && (settings.quietHours.start > settings.quietHours.end ? h >= settings.quietHours.start || h < settings.quietHours.end : h >= settings.quietHours.start && h < settings.quietHours.end);
    if (!quiet && h >= profile.replyHours[0] && h < profile.replyHours[1]) {
      // Aim for :10 when we land on the window's first hour.
      const minutes = new Date(t).getUTCMinutes();
      return t === from && minutes > 0 ? t : t - minutes * MIN + 10 * MIN;
    }
    t = Math.floor(t / HOUR) * HOUR + HOUR;
  }
  return outsideQuietHours(from, settings.quietHours);
}

const daysWord = (n: number) => (n <= 1 ? "1 day" : `${Math.ceil(n)} days`);

/**
 * How long to wait for a reply before switching channel: shorter within the
 * hotel's speed-up days before close, and above its chase-sooner amount.
 */
export function switchAfter(amount: number, postedMs: number, sentMs: number, bounds: HotelBounds = DEFAULT_BOUNDS, tag?: string): { wait: number; why?: string } {
  const daysToClose = (statementClose(postedMs) - sentMs) / DAY;
  const lead = tag ? `${tag} · ` : "";
  if (daysToClose <= bounds.speedUpDays) return { wait: 6 * HOUR, why: `${lead}statement closes in ${daysWord(daysToClose)}` };
  if (amount >= bounds.chaseAbove) return { wait: 8 * HOUR, why: `${lead}over ${usd(bounds.chaseAbove)}, ${usd(amount)}` };
  return { wait: 24 * HOUR };
}

/** Whether to escalate: only within the hotel's escalation window before close, after enough unanswered messages. */
export function shouldEscalate(unanswered: number, msToClose: number, settings: FollowUpSettings, bounds: HotelBounds = DEFAULT_BOUNDS): boolean {
  const rules = leniencyRules(bounds.leniency);
  return settings.escalate !== false && unanswered >= rules.minUnanswered && msToClose <= rules.escalateWithinDays * DAY;
}

/** The first time to ask: Strict asks the same day (outside quiet hours); Relaxed waits past the next reply window. */
export function firstAskTime(postedMs: number, profile: ReplyProfile, settings: FollowUpSettings, bounds: HotelBounds = DEFAULT_BOUNDS): number {
  const rules = leniencyRules(bounds.leniency);
  if (rules.sameDay) return outsideQuietHours(postedMs + 10 * MIN, settings.quietHours);
  return sendTime(postedMs + 10 * MIN + rules.delayHours * HOUR, profile, settings);
}

/** Whether policy needs anything from this charge at all. */
export function policyNeedsReceipt(amount: number, threshold: number): boolean {
  return amount > threshold;
}

function askLine(item: FollowUpSubject): string {
  const asks: Ask[] = item.asks ?? ["receipt"];
  const what = asks.map((a) => (a === "receipt" ? "the receipt" : a === "memo" ? "a short memo" : "who attended")).join(" and ");
  return `${what} for ${item.merchant}, ${usd(item.amount)} on ${formatAgentDay(item.postedAt)}`;
}

/** The message text, in the chosen tone. Several items become one list. */
export function composeMessage(name: string, items: FollowUpSubject[], tone: AgentTone): string {
  const n = firstName(name);
  if (items.length > 1) {
    const list = items.map((i) => `• ${askLine(i)}`).join("\n");
    if (tone === "firm") return `${n}, these are needed before the statement closes:\n${list}\nReply with photos.`;
    if (tone === "neutral") return `Hi ${n}, please send:\n${list}\nPhotos are fine.`;
    return `Hi ${n}! Could you send these when you have a moment?\n${list}\nPhotos are perfect. Thank you!`;
  }
  const line = askLine(items[0]);
  if (tone === "firm") return `${n}, ${line} is needed before the statement closes. Reply with a photo.`;
  if (tone === "neutral") return `Hi ${n}, please send ${line}. Reply with a photo.`;
  return `Hi ${n}! Could you send ${line}? A photo is perfect. Thank you!`;
}

type Group = { items: AgentItem[]; sendAt: number };

/** Items still open at a send time travel together in one message. */
export function batch(items: AgentItem[], profile: ReplyProfile, settings: FollowUpSettings, bounds: HotelBounds = DEFAULT_BOUNDS): Group[] {
  const sorted = [...items].sort((a, b) => a.postedAt.localeCompare(b.postedAt));
  const groups: Group[] = [];
  for (const it of sorted) {
    const posted = Date.parse(it.postedAt);
    const open = groups.at(-1);
    if (open && posted <= open.sendAt) open.items.push(it);
    else groups.push({ items: [it], sendAt: firstAskTime(posted, profile, settings, bounds) });
  }
  return groups;
}

/**
 * Plans every item for one person. Returns one FollowUp per item, events cut
 * at `now`, with the next step when something is still open.
 */
export function planPerson(items: AgentItem[], ctx: AgentContext): FollowUp[] {
  const base = ctx.settings ?? DEFAULT_FOLLOWUP_SETTINGS;
  const { now, profile } = ctx;
  if (!items.length) return [];
  const bounds = ctx.bounds ?? DEFAULT_BOUNDS;
  const rules = leniencyRules(bounds.leniency);
  const tag = `${LENIENCY_LABEL[bounds.leniency]} at ${ctx.propertyLabel ?? "this hotel"}`;
  // Leniency caps the weekly messages (Relaxed 2, Strict daily); Balanced keeps the guardrail.
  const settings: FollowUpSettings = { ...base, maxPerWeek: bounds.leniency === "relaxed" ? Math.min(2, base.maxPerWeek) : rules.maxPerWeek ?? base.maxPerWeek };
  // The escalation contact is the hotel's: its GM, or Finance.
  const manager = bounds.escalateTo === "finance" ? "Amanda Yeung" : managerFor(items[0].personId, items[0].propertyCode);
  const name = items[0].personName;
  const first = firstName(name);
  const order = channelOrder(profile, settings);
  const out: FollowUp[] = [];
  const habit = `${first} usually replies ${ON[order[0]]} ${timeWord(profile.replyHours)}`;

  // Stop: policy needs nothing from charges at or under the threshold.
  const needed = items.filter((i) => {
    if (policyNeedsReceipt(i.amount, ctx.receiptThreshold)) return true;
    out.push({ subject: i, events: [{ kind: "stopped", at: i.postedAt, label: "No message needed", why: `Policy asks for receipts over ${usd(ctx.receiptThreshold)}` }], status: "received", manager, mode: "autonomous", messages: 0 });
    return false;
  });

  // Forwarded receipts are matched with no message at all (including any that
  // arrived before the first message was due).
  const forwarded = (x: AgentItem) => x.scenario === "forwarded" || (x.received && firstAskTime(Date.parse(x.postedAt), profile, settings, bounds) > now);
  for (const i of needed.filter(forwarded)) {
    const at = Date.parse(i.postedAt) + (40 + (i.amount % 50)) * MIN;
    const matched = Math.min(at, now - 5 * MIN);
    out.push({ subject: i, events: [{ kind: "received", at: iso(matched), label: "Receipt matched from a forwarded email", why: `Forwarded to the receipt address · ${i.merchant}, ${usd(i.amount)}, ${formatAgentDay(i.postedAt)}` }], status: "received", receivedAt: iso(matched), manager, mode: "autonomous", via: "forwarded", messages: 0 });
  }

  // Received and open items are batched separately, so each keeps its own story.
  const rest = needed.filter((x) => !forwarded(x));
  // "Tonight" and escalation stories always travel alone.
  const solo = (x: AgentItem) => x.scenario === "tonight" || x.scenario === "escalate";
  const groups = [
    ...rest.filter(solo).map((x) => ({ items: [x], sendAt: firstAskTime(Date.parse(x.postedAt), profile, settings, bounds) })),
    ...batch(rest.filter((x) => x.received && !solo(x)), profile, settings, bounds),
    ...batch(rest.filter((x) => !x.received), profile, settings, bounds),
  ];
  for (const g of groups) {
    // One story per message: escalation and "tonight" take precedence over a switch.
    const PRIORITY: Scenario[] = ["escalate", "tonight", "after-switch", "waiting", "first-message"];
    const scenario = PRIORITY.find((p) => g.items.some((i) => i.scenario === p)) ?? "first-message";
    const lead = g.items[0];
    const postedMs = Date.parse(lead.postedAt);
    const total = g.items.reduce((s, i) => s + i.amount, 0);
    const events: FollowUpEvent[] = [];
    const add = (e: FollowUpEvent) => {
      if (Date.parse(e.at) <= now) events.push(e);
    };
    let next: NextStep | undefined;
    let receivedAt: number | null = null;
    let messages = 0;
    const waited = g.sendAt - postedMs > 2 * HOUR;
    const sendWhy =
      bounds.leniency === "strict"
        ? `${tag} · asks the same day`
        : bounds.leniency === "relaxed"
          ? `${tag} · waited past ${first}'s usual reply window`
          : g.items.length > 1
            ? `One message for ${g.items.length} receipts`
            : waited
              ? `Waited until ${formatAgentTime(iso(g.sendAt))} — ${habit}`
              : `${CHANNEL_LABEL[order[0]]} is where ${first} replies fastest`;
    const message = composeMessage(name, g.items, settings.tone);

    if (g.sendAt > now) {
      next = { at: iso(g.sendAt), channel: order[0], label: `${CHANNEL_LABEL[order[0]]} · ${SHORT_WEEKDAY(g.sendAt)} ${formatAgentTime(iso(g.sendAt))}`, why: bounds.leniency === "relaxed" ? `${tag} · waiting past ${first}'s usual reply window` : `Waiting until ${formatAgentTime(iso(g.sendAt))} — ${habit}` };
    } else {
      add({ kind: "request", at: iso(g.sendAt), channel: order[0], label: VERB[order[0]](name), message, why: sendWhy });
      messages++;
      const reply = g.sendAt + profile.replyMinutes * MIN;
      const sw = switchAfter(total, postedMs, g.sendAt, bounds, tag);
      const second = order[1] ?? order[0];
      const switchAt = sendTime(g.sendAt + sw.wait, profile, settings);

      if (scenario === "first-message") {
        receivedAt = reply;
      } else if (scenario === "tonight") {
        add({ kind: "reply", at: iso(reply), channel: order[0], label: `${first} replied: “I'll send it tonight”`, why: "Reply read; following up at the time given" });
        const tonight = new Date(reply);
        const eight = Date.UTC(tonight.getUTCFullYear(), tonight.getUTCMonth(), tonight.getUTCDate(), 24, 0); // 8:00pm New York (UTC−4)
        add({ kind: "reminder", at: iso(eight), channel: order[0], label: `Followed up ${ON[order[0]]} at 8:00pm`, message: `Hi ${first}, a quick nudge on ${g.items.length > 1 ? "those receipts" : `the ${lead.merchant} receipt`} for tonight.`, why: `${first} said tonight` });
        messages++;
        receivedAt = eight + 35 * MIN;
      } else if (scenario === "after-switch") {
        add({ kind: "reminder", at: iso(switchAt), channel: second, label: SWITCH[second], message: `Hi ${first}, following up here: ${askLine(lead)}.`, why: `No reply ${ON[order[0]]} since ${WEEKDAY(g.sendAt)}${sw.why ? ` · ${sw.why}` : ""}` });
        messages++;
        receivedAt = switchAt + profile.replyMinutes * 2 * MIN;
      } else if (scenario === "escalate") {
        const close = statementClose(postedMs);
        add({ kind: "reminder", at: iso(switchAt), channel: second, label: SWITCH[second], message: `Hi ${first}, following up here: ${askLine(lead)}.`, why: `No reply ${ON[order[0]]} since ${WEEKDAY(g.sendAt)}` });
        const third = sendTime(switchAt + 2 * DAY, profile, settings);
        add({ kind: "reminder", at: iso(third), channel: order[0], label: `Reminder ${ON[order[0]]}`, message: `Hi ${first}, one more note on ${askLine(lead)}.`, why: `Statement closes ${formatAgentDay(iso(close))}` });
        messages += 2;
        const tell = sendTime(close - rules.escalateWithinDays * DAY, profile, settings);
        if (settings.tellBeforeEscalating) add({ kind: "told", at: iso(tell), channel: order[0], label: `Told ${first} before letting ${manager} know`, message: `Hi ${first}, the statement closes ${formatAgentDay(iso(close))}. If the ${lead.merchant} receipt isn't in by tomorrow morning, I'll let ${manager} know.`, why: `Statement closes ${formatAgentDay(iso(close))} · no reply after 3 messages` });
        const esc = tell + 20 * HOUR;
        add({ kind: "escalated", at: iso(esc), channel: "email", label: `Let ${manager} know`, message: `${name}'s receipt for ${askLine(lead)} is still open before the statement closes.`, why: `Statement closes ${formatAgentDay(iso(close))} · ${first} was told first` });
        messages += 2;
        receivedAt = esc + 3 * HOUR;
      } else {
        // Still open: switch channel when the wait runs out, then keep going
        // every couple of days (daily near close), within the weekly limit.
        const close = statementClose(postedMs);
        const sent = [g.sendAt];
        let t = switchAt;
        let ch = second;
        let firstSwitch = true;
        for (let guard = 0; guard < 30 && t <= now; guard++) {
          const week = sent.filter((x) => x > t - 7 * DAY);
          if (week.length >= settings.maxPerWeek) {
            t = sendTime(week[0] + 7 * DAY, profile, settings);
            continue;
          }
          const left = (close - t) / DAY;
          add({ kind: "reminder", at: iso(t), channel: ch, label: firstSwitch ? SWITCH[ch] : `Reminder ${ON[ch]}`, message: `Hi ${first}, following up on ${askLine(lead)}.`, why: firstSwitch ? `No reply ${ON[order[0]]} since ${WEEKDAY(g.sendAt)}${sw.why ? ` · ${sw.why}` : ""}` : bounds.leniency === "strict" || left <= bounds.speedUpDays ? `${tag} · statement closes in ${daysWord(left)}` : `No reply since ${WEEKDAY(sent.at(-1)!)} · Statement closes ${formatAgentDay(iso(close))}` });
          messages++;
          sent.push(t);
          firstSwitch = false;
          ch = ch === order[0] ? second : order[0];
          // Back off: 2, then 3, then 4 days between messages; daily within the speed-up days before close (Strict: always daily).
          const gap = rules.reminderGapDays ? rules.reminderGapDays * DAY : (close - t) / DAY <= bounds.speedUpDays ? DAY : Math.min(4, 1 + sent.length) * DAY;
          t = sendTime(t + gap, profile, settings);
        }
        const week = sent.filter((x) => x > t - 7 * DAY);
        if (week.length >= settings.maxPerWeek) {
          const resume = sendTime(week[0] + 7 * DAY, profile, settings);
          next = { at: iso(resume), channel: ch, label: `${CHANNEL_LABEL[ch]} · ${SHORT_WEEKDAY(resume)} ${formatAgentTime(iso(resume))}`, why: bounds.leniency === "relaxed" ? `${tag} · ${settings.maxPerWeek} messages this week, the limit` : `${settings.maxPerWeek} messages this week, the limit` };
        } else {
          const leftNext = (close - t) / DAY;
          next = { at: iso(t), channel: ch, label: `${CHANNEL_LABEL[ch]} · ${SHORT_WEEKDAY(t)} ${formatAgentTime(iso(t))}`, why: firstSwitch ? (sw.why ? `Sooner than usual · ${sw.why}` : `If no reply ${ON[order[0]]} by then`) : bounds.leniency === "strict" || leftNext <= bounds.speedUpDays ? `${tag} · statement closes in ${daysWord(leftNext)}` : `Statement closes ${formatAgentDay(iso(close))}` };
        }
      }
    }

    for (const it of g.items) {
      const own = [...events];
      let status: FollowUp["status"] = "waiting";
      let arrived: number | null = null;
      if (it.received) {
        // A receipt already on file arrived before now, whatever the pattern says.
        arrived = Math.min(receivedAt ?? now - 20 * MIN, now - 10 * MIN);
        if (arrived < g.sendAt && g.sendAt <= now) arrived = Math.min(g.sendAt + profile.replyMinutes * MIN, now - 10 * MIN);
        own.push({ kind: "received", at: iso(arrived), label: "Receipt received and matched", why: `Photo matched ${it.merchant}, ${usd(it.amount)}, ${formatAgentDay(it.postedAt)}` });
        status = "received";
      }
      out.push({ subject: it, events: own.sort((a, b) => a.at.localeCompare(b.at)), status, receivedAt: arrived !== null ? iso(arrived) : undefined, manager, mode: "autonomous", next: status === "waiting" ? next : undefined, via: "message", messages });
    }
  }
  return out;
}

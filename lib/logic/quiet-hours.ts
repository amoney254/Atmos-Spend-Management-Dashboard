import { QUIET_HOURS_CHANNELS, type Channel } from "@/lib/config/notification-events";

// Quiet hours hold SMS, push, Slack and Teams until the window ends. Urgent
// events are still sent. Email and in-app are never held.

export type QuietHours = { enabled: boolean; start: string; end: string; timeZone: string };

function localParts(at: Date, timeZone: string) {
  const f = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZoneName: "shortOffset" });
  const parts = Object.fromEntries(f.formatToParts(at).map((p) => [p.type, p.value]));
  const off = /GMT([+-]\d+)?(?::(\d+))?/.exec(parts.timeZoneName ?? "GMT")!;
  const offsetMin = (Number(off[1] ?? 0) * 60) + (off[1]?.startsWith("-") ? -1 : 1) * Number(off[2] ?? 0);
  return { date: `${parts.year}-${parts.month}-${parts.day}`, minutes: Number(parts.hour) * 60 + Number(parts.minute), offsetMin };
}

const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

export function inQuietHours(at: Date, q: QuietHours): boolean {
  if (!q.enabled) return false;
  const { minutes } = localParts(at, q.timeZone);
  const s = toMin(q.start);
  const e = toMin(q.end);
  return s <= e ? minutes >= s && minutes < e : minutes >= s || minutes < e;
}

/** When a notification goes out: now, or the end of quiet hours for held channels. */
export function deliveryTime(at: Date, channel: Channel, urgent: boolean, q: QuietHours): Date {
  if (urgent || !QUIET_HOURS_CHANNELS.includes(channel) || !inQuietHours(at, q)) return at;
  const { date, minutes, offsetMin } = localParts(at, q.timeZone);
  const end = toMin(q.end);
  const dayShift = minutes >= end ? 1 : 0;
  const base = Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)) + dayShift, 0, end);
  return new Date(base - offsetMin * 60_000);
}

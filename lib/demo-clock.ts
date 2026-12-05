// The demo runs on a fixed date (Monday, Oct 19, 2026, 9:00 AM Eastern). New
// comments and live alerts are stamped on that clock, moved on by however
// long the app has been open, so "just now" and the order of events read right.

import { SEED_NOW } from "@/lib/seed/now";

const OPENED_AT = Date.now();

/** Demo time now, as an ISO string with the Eastern offset ("2026-10-19T09:14:00-04:00"). */
export function demoNowISO(): string {
  const at = new Date(SEED_NOW.getTime() + (Date.now() - OPENED_AT));
  // Eastern daylight time on the demo date: UTC-4.
  const local = new Date(at.getTime() - 4 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${local.getUTCFullYear()}-${pad(local.getUTCMonth() + 1)}-${pad(local.getUTCDate())}T${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}:${pad(local.getUTCSeconds())}-04:00`;
}

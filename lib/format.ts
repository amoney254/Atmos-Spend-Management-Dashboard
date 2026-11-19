import { SEED_NOW } from "./seed/now";
import { diffDays, nyDateOf, parseISODate, type ISODate } from "./dates";

const MINUS = "−";
const TZ = "America/New_York";

/** "$16,780.40" with cents, "$482,310" without, "$3.42M" / "$45.1K" compact, "−$1,184.00" negative. */
export function formatCurrency(usd: number, opts: { cents?: boolean; compact?: boolean } = {}): string {
  const { cents = false, compact = false } = opts;
  const sign = usd < 0 ? MINUS : "";
  const abs = Math.abs(usd);

  if (compact) {
    if (abs >= 1_000_000_000) return `${sign}$${(abs / 1_000_000_000).toFixed(2)}B`;
    if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
    if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(1)}K`;
  }

  const formatted = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: cents ? 2 : 0,
    maximumFractionDigits: cents ? 2 : 0,
  }).format(abs);

  return `${sign}$${formatted}`;
}

/** Shorthand for the table/detail money format. */
export function money(usd: number): string {
  return formatCurrency(usd, { cents: true });
}

export function formatNumber(value: number, decimals = 0): string {
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

export function formatPercent(value: number, decimals = 1): string {
  return `${value < 0 ? MINUS : ""}${Math.abs(value).toFixed(decimals)}%`;
}

export function formatSignedPercent(value: number, decimals = 1, unit: "%" | "pp" = "%"): string {
  const sign = value > 0 ? "+" : value < 0 ? MINUS : "";
  return `${sign}${Math.abs(value).toFixed(decimals)}${unit}`;
}

function isCalendarDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function toDate(value: Date | string): { date: Date; tz: string } {
  if (typeof value === "string" && isCalendarDate(value)) return { date: parseISODate(value), tz: "UTC" };
  return { date: typeof value === "string" ? new Date(value) : value, tz: TZ };
}

/** Table format: "Oct 28". */
export function formatDate(value: Date | string): string {
  const { date, tz } = toDate(value);
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: tz }).format(date);
}

/** Detail and drawer format: "Oct 28, 2026". */
export function formatDateLong(value: Date | string): string {
  const { date, tz } = toDate(value);
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: tz }).format(date);
}

/** "Oct 2026". */
export function formatMonth(value: Date | string): string {
  const { date, tz } = toDate(typeof value === "string" && value.length === 7 ? `${value}-01` : value);
  return new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: tz }).format(date);
}

/** "Mon". */
export function formatWeekday(value: Date | string): string {
  const { date, tz } = toDate(value);
  return new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: tz }).format(date);
}

/** Timestamp format: "Oct 19, 9:12 AM" (Eastern). */
export function formatTimestamp(value: Date | string): string {
  const d = typeof value === "string" ? new Date(value) : value;
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: TZ }).format(d);
}

/** Relative under 30 days ("2 days ago", "3 weeks ago"), absolute after ("Apr 12"). */
export function formatRelativeDate(value: Date | string, now: Date = SEED_NOW): string {
  const iso = typeof value === "string" && isCalendarDate(value) ? value : nyDateOf(value);
  const days = Math.max(0, diffDays(iso, nyDateOf(now)));

  if (days < 30) {
    if (days === 0) return "Today";
    if (days === 1) return "1 day ago";
    if (days < 14) return `${days} days ago`;
    const weeks = Math.round(days / 7);
    return weeks === 1 ? "1 week ago" : `${weeks} weeks ago`;
  }

  return formatDate(iso);
}

/** "4 min ago", "3 hours ago", "2 days ago" — for sync timestamps. */
export function formatAgo(value: Date | string, now: Date = SEED_NOW): string {
  const d = typeof value === "string" ? new Date(value) : value;
  const minutes = Math.max(0, Math.round((now.getTime() - d.getTime()) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return hours === 1 ? "1 hour ago" : `${hours} hours ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? "1 day ago" : `${days} days ago`;
}

/** "in 9 days", "Today", "2 days overdue" relative to `today`. */
export function formatDueRelative(due: ISODate, today: ISODate): string {
  const days = diffDays(today, due);
  if (days === 0) return "Due today";
  if (days === 1) return "Tomorrow";
  if (days > 0) return `in ${days} days`;
  return days === -1 ? "1 day overdue" : `${-days} days overdue`;
}

/** "2.9×". */
export function formatMultiple(value: number): string {
  if (!Number.isFinite(value)) return "—";
  return `${value.toFixed(1)}×`;
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${formatNumber(n)} ${n === 1 ? one : many}`;
}

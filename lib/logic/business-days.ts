import { addDays, weekday, type ISODate } from "@/lib/dates";

/** Federal Reserve holidays inside the app's planning horizon. */
export const BANK_HOLIDAYS: readonly ISODate[] = ["2026-11-11", "2026-11-26", "2026-12-25", "2027-01-01", "2027-01-18", "2027-02-15"];

const HOLIDAY_SET = new Set(BANK_HOLIDAYS);

/** ACH cutoff: payments initiated after 3:00 PM ET go out the next business day. */
export const ACH_CUTOFF_HOUR_ET = 15;

/** Standard ACH arrives this many business days after the pay date. */
export const ACH_SETTLEMENT_BUSINESS_DAYS = 2;

export function isBankHoliday(date: ISODate): boolean {
  return HOLIDAY_SET.has(date);
}

export function isBusinessDay(date: ISODate): boolean {
  const wd = weekday(date);
  return wd !== 0 && wd !== 6 && !isBankHoliday(date);
}

/** Same day if already a business day, otherwise the next one. */
export function nextBusinessDay(date: ISODate): ISODate {
  let d = date;
  while (!isBusinessDay(d)) d = addDays(d, 1);
  return d;
}

export function previousBusinessDay(date: ISODate): ISODate {
  let d = date;
  while (!isBusinessDay(d)) d = addDays(d, -1);
  return d;
}

export function addBusinessDays(date: ISODate, n: number): ISODate {
  if (n < 0) return subtractBusinessDays(date, -n);
  let d = date;
  let left = n;
  while (left > 0) {
    d = addDays(d, 1);
    if (isBusinessDay(d)) left--;
  }
  return d;
}

export function subtractBusinessDays(date: ISODate, n: number): ISODate {
  let d = date;
  let left = n;
  while (left > 0) {
    d = addDays(d, -1);
    if (isBusinessDay(d)) left--;
  }
  return d;
}

/** Parts of a timestamp in America/New_York. */
export function easternParts(at: Date): { date: ISODate; hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "0";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, hour: Number(get("hour")), minute: Number(get("minute")) };
}

/** True when `at` is at or after 3:00 PM ET. */
export function isAfterAchCutoff(at: Date): boolean {
  const { hour } = easternParts(at);
  return hour >= ACH_CUTOFF_HOUR_ET;
}

/** The business day an ACH payment initiated at `at` actually goes out. */
export function achSendDate(at: Date): ISODate {
  const { date } = easternParts(at);
  if (!isBusinessDay(date)) return nextBusinessDay(date);
  return isAfterAchCutoff(at) ? addBusinessDays(date, 1) : date;
}

/** Earliest pay date selectable "now": today before the cutoff, otherwise the next business day. */
export function earliestPayDate(now: Date): ISODate {
  return achSendDate(now);
}

/** Standard ACH arrival: pay date + 2 business days. */
export function achArrivalDate(payDate: ISODate): ISODate {
  return addBusinessDays(payDate, ACH_SETTLEMENT_BUSINESS_DAYS);
}

/** Default ACH pay date: due date minus 2 business days, or the earliest available date if that is past. */
export function defaultPayDate(dueDate: ISODate, now: Date): ISODate {
  const target = subtractBusinessDays(dueDate, ACH_SETTLEMENT_BUSINESS_DAYS);
  const earliest = earliestPayDate(now);
  return target < earliest ? earliest : target;
}

/** True while a scheduled payment can still be cancelled (before 3 PM ET on its pay date). */
export function canCancelBefore(payDate: ISODate, now: Date): boolean {
  const { date, hour } = easternParts(now);
  if (date < payDate) return true;
  if (date > payDate) return false;
  return hour < ACH_CUTOFF_HOUR_ET;
}

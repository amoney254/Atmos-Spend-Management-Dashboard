import { addDays, type ISODate } from "@/lib/dates";
import { addBusinessDays, easternParts, isBusinessDay, nextBusinessDay, previousBusinessDay } from "./business-days";

// ΛTMOS card statement timing, in one place (Update 5 §2). Statements,
// Overview "Statement due", Autopay, Make a Payment and the cash-out
// forecasts all read these.
//
// - A statement covers the calendar month and closes on its last day.
// - Payment is due 21 days after the statement closes.
// - Payments made before 11:00 AM ET process the same business day; later
//   ones (and any made on a weekend or holiday) process the next business day.
// - One-day courtesy: a payment scheduled on the due date after 11:00 AM ET
//   processes the next business day and still counts as on time.
// - Autopay pays 3 days before the due date.

export const STATEMENT_DUE_DAYS = 21;
export const PAYMENT_CUTOFF_HOUR_ET = 11;
export const AUTOPAY_DAYS_BEFORE_DUE = 3;

/** "YYYY-MM" of a statement's month. */
export type StatementMonth = string;

export function statementStart(month: StatementMonth): ISODate {
  return `${month}-01`;
}

/** The statement closes on the last day of its calendar month. */
export function statementClose(month: StatementMonth): ISODate {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

/** Due 21 days after the close: the October statement closes Oct 31 and is due Nov 21. */
export function statementDue(month: StatementMonth): ISODate {
  return addDays(statementClose(month), STATEMENT_DUE_DAYS);
}

/** Autopay pays 3 days before the due date. */
export function autopayDate(month: StatementMonth): ISODate {
  return addDays(statementDue(month), -AUTOPAY_DAYS_BEFORE_DUE);
}

/** The month a date's charges are billed on. */
export function statementMonthOf(date: ISODate): StatementMonth {
  return date.slice(0, 7);
}

/** The business day a payment made on `date` at `hourET` processes: the same day before 11:00 AM ET, otherwise the next business day. */
export function processingDate(date: ISODate, hourET: number): ISODate {
  if (!isBusinessDay(date)) return nextBusinessDay(date);
  return hourET < PAYMENT_CUTOFF_HOUR_ET ? date : addBusinessDays(date, 1);
}

/** processingDate for an instant. */
export function processingDateAt(at: Date): ISODate {
  const { date, hour } = easternParts(at);
  return processingDate(date, hour);
}

/**
 * On time when the payment is made on or before the due date. A payment on
 * the due date after the cutoff processes the next business day and still
 * counts (the one-day courtesy).
 */
export function isOnTime(paymentDate: ISODate, due: ISODate): boolean {
  return paymentDate <= due;
}

/** The latest processing date that still counts as on time: the business day after the due date (or the due date's own next business day when it falls on a weekend). */
export function lastOnTimeProcessingDate(due: ISODate): ISODate {
  return isBusinessDay(due) ? addBusinessDays(due, 1) : nextBusinessDay(due);
}

/** Business days a payment can be scheduled for: from the earliest processing date through the due date (or the last business day before it). */
export function payableDates(now: Date, due: ISODate): ISODate[] {
  const first = processingDateAt(now);
  const last = isBusinessDay(due) ? due : previousBusinessDay(due);
  const out: ISODate[] = [];
  for (let d = first; d <= last; d = addBusinessDays(d, 1)) out.push(d);
  return out;
}

/** The default payment date: the due date, or the last business day before it. */
export function defaultStatementPayDate(due: ISODate): ISODate {
  return isBusinessDay(due) ? due : previousBusinessDay(due);
}

/** The courtesy note shown under the date picker, as a fact. */
export const COURTESY_NOTE = "Payments made after 11:00 AM ET process the next business day. A payment made on the due date after 11:00 AM ET processes the next business day and still counts as on time.";

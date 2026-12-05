// Monthly recap: a short plain-English write-up of the month so far, for the
// group or one property, ready to send to owners. Rules over the demo data.

import { allSpendInsights, inScope, sameDaysLastMonth, splitTotals, type AllSpendRecord } from "@/lib/data/all-spend";
import { DEPARTMENT_LABEL } from "@/lib/config/usali";
import { propertyName } from "@/lib/data/properties";
import { formatCurrency } from "@/lib/format";
import type { Bill } from "@/lib/types";

const short = (v: number) => formatCurrency(v, { compact: true }).replace(/K$/, "k");
const monthName = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", timeZone: "UTC" });
const dayOf = (iso: string) => Number(iso.slice(8, 10));
const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;

export function billInScope(b: Bill, scope: string | null): boolean {
  if (!scope) return true;
  return b.propertyCode === scope || !!b.allocation?.splits.some((s) => s.propertyCode === scope);
}

export type MonthRecap = { title: string; paragraphs: string[]; text: string };

export function monthRecap(input: { records: AllSpendRecord[]; bills: Bill[]; scope: string | null; today: string; cardUse?: { used: number; limit: number } | null }): MonthRecap {
  const { records, bills, scope, today } = input;
  const monthStart = `${today.slice(0, 7)}-01`;
  const prev = sameDaysLastMonth(monthStart, today);
  const scoped = inScope(records, scope);
  const current = scoped.filter((r) => r.date >= monthStart && r.date <= today);
  const previous = scoped.filter((r) => r.date >= prev.start && r.date <= prev.end);
  const now = splitTotals(current);
  const before = splitTotals(previous);
  const delta = before.total ? ((now.total - before.total) / before.total) * 100 : 0;
  const i = allSpendInsights(current, previous);
  const who = scope ? propertyName(scope) : "Hotelify Group";
  const month = monthName(today);
  const lastMonth = monthName(prev.start);

  const p1: string[] = [];
  p1.push(`${who} spent ${short(now.total)} in ${month} through the ${ordinal(dayOf(today))}, ${delta >= 0 ? "up" : "down"} ${Math.abs(delta).toFixed(1)}% on the same days of ${lastMonth}.`);
  p1.push(`Invoices made up ${short(now.invoices)} and card spend ${short(now.card)}.`);
  if (i.dept) p1.push(`${DEPARTMENT_LABEL[i.dept.key]} was the largest department at ${short(i.dept.amount)}, ${Math.round((i.dept.amount / (now.total || 1)) * 100)}% of spend.`);
  if (i.vendor) p1.push(`The top vendor was ${i.vendor.name} at ${short(i.vendor.total)}.`);

  const p2: string[] = [];
  const mover = i.movers[0];
  if (mover && Math.abs(mover.change) > 0) p2.push(`The biggest change was ${DEPARTMENT_LABEL[mover.department]}, ${mover.change >= 0 ? "up" : "down"} ${short(Math.abs(mover.change))} on ${lastMonth}.`);
  if (i.largest) p2.push(`The largest single ${i.largest.source === "card" ? "charge" : "invoice"} was ${i.largest.vendor} for ${short(i.largest.amount)}.`);
  if (!scope && i.property) p2.push(`${propertyName(i.property.key)} spent the most of any property at ${short(i.property.amount)}.`);

  const waiting = bills.filter((b) => b.status === "needs-approval" && billInScope(b, scope));
  const overdue = waiting.filter((b) => b.dueDate < today);
  const p3: string[] = [];
  if (waiting.length) {
    const total = waiting.reduce((s, b) => s + b.total, 0);
    p3.push(`${waiting.length} ${waiting.length === 1 ? "invoice" : "invoices"} worth ${short(total)} ${waiting.length === 1 ? "is" : "are"} waiting for approval${overdue.length ? `, ${overdue.length} of them past due` : ""}.`);
  } else p3.push("No invoices are waiting for approval.");
  if (input.cardUse && input.cardUse.limit > 0) p3.push(`The card is at ${Math.round((input.cardUse.used / input.cardUse.limit) * 100)}% of its ${short(input.cardUse.limit)} ${scope ? "sub-limit" : "limit"}.`);

  const paragraphs = [p1.join(" "), p2.join(" "), p3.join(" ")].filter(Boolean);
  const title = `${who}: ${month} so far`;
  return { title, paragraphs, text: `${title}\n\n${paragraphs.join("\n\n")}` };
}

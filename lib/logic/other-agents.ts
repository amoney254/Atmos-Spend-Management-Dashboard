import type { Bill, CardTransaction, Department } from "@/lib/types";
import type { AgentMode } from "@/lib/data/agents";

// The USALI coding and invoice capture agents, decided the same way as the
// receipt agent: deterministic, with a factual "why" on every decision, and a
// fixed-rules mode as the option.

export type Decision = { id: string; at: string; title: string; why: string; needsPerson?: boolean; href: string };

/** Above this, a repair might be a capital project: a person decides. */
export const CAPITALIZATION_THRESHOLD = 2_500;
const REPAIR_MERCHANTS = ["Home Depot Pro", "Lowe's", "Grainger", "Ace Hardware"];
const GENERAL_MERCHANDISE = ["Amazon Business", "Target", "Walmart", "Costco Business Center"];
const DEPT_SHORT: Record<Department, string> = { fnb: "F&B", rooms: "Rooms", pom: "POM", its: "ITS", sm: "S&M", ag: "A&G", utilities: "Utilities", capex: "Capex", nonop: "Non-operating" };

const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const atOf = (t: CardTransaction) => `${t.date}T${t.time}:00-04:00`;

/**
 * How each card charge was coded. Autonomous: past coding for this merchant,
 * then receipt line items for general merchandise, then the merchant, then the
 * cardholder's team default; a person only for real judgment calls (a repair
 * merchant above the capitalization threshold, or no code at all). Fixed: the
 * merchant mapping only, everything else to a person.
 */
export function codingDecisions(txns: CardTransaction[], opts: { mode: AgentMode; teamOf: (personId: string) => string | undefined; approver: string }): Decision[] {
  const seen = new Map<string, number>();
  const sorted = [...txns].filter((t) => t.status !== "declined").sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const out: Decision[] = [];
  for (const t of sorted) {
    const key = `${t.cardholderId}|${t.merchant}`;
    const before = seen.get(key) ?? 0;
    seen.set(key, before + 1);
    const code = t.glAccount ? `${DEPT_SHORT[t.department]} · ${t.glAccount}` : null;
    const href = `/card/transactions?tab=all&range=90d&txn=${t.id}`;
    const base = { id: t.id, at: atOf(t), href };
    if (!code || (REPAIR_MERCHANTS.includes(t.merchant) && t.amount > CAPITALIZATION_THRESHOLD)) {
      out.push({ ...base, needsPerson: true, title: `Asked ${opts.approver}: ${t.merchant}, ${usd(t.amount)} — repair or capital project?`, why: code ? `Over the ${usd(CAPITALIZATION_THRESHOLD)} capitalization threshold` : "Merchant, receipt and past coding don't settle it" });
      continue;
    }
    if (opts.mode === "fixed") {
      out.push({ ...base, title: `${t.merchant}, ${usd(t.amount)} → ${code}`, why: "Fixed rules: merchant mapping" });
      continue;
    }
    if (before >= 2) out.push({ ...base, title: `${t.merchant}, ${usd(t.amount)} → ${code}`, why: `Coded like ${t.cardholderName.split(" ")[0]}'s last ${before} ${t.merchant} charges` });
    else if (GENERAL_MERCHANDISE.includes(t.merchant)) out.push({ ...base, title: `${t.merchant}, ${usd(t.amount)} → ${code}`, why: `Receipt line items: ${t.category.toLowerCase()}` });
    else if (opts.teamOf(t.cardholderId) && before === 0 && t.category === "Office supplies") out.push({ ...base, title: `${t.merchant}, ${usd(t.amount)} → ${code}`, why: `${opts.teamOf(t.cardholderId)} team default` });
    else out.push({ ...base, title: `${t.merchant}, ${usd(t.amount)} → ${code}`, why: `${t.merchant} is ${t.category.toLowerCase()} (MCC ${t.mcc})` });
  }
  return out.reverse();
}

/**
 * Invoices read from vendor emails into drafts. Autonomous: matches the
 * vendor, holds duplicates and attaches recurring schedules. Fixed: drafts
 * only, with the vendor matched by sender address.
 */
export function captureDecisions(bills: Bill[], opts: { mode: AgentMode; vendorName: (id: string | null) => string; monthPrefix: string; schedules?: { id: string; vendorId: string; propertyCode?: string }[] }): Decision[] {
  const scheduleFor = (b: Bill) => b.recurringId ?? opts.schedules?.find((r) => r.vendorId === b.vendorId && (!r.propertyCode || r.propertyCode === b.propertyCode))?.id;
  return bills
    .filter((b) => b.receivedVia === "email" && b.receivedAt.slice(0, 7) === opts.monthPrefix)
    .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt))
    .map((b) => {
      const name = b.vendorId ? opts.vendorName(b.vendorId) : "a new sender";
      const base = { id: b.id, at: b.receivedAt, href: `/billpay/bills/${b.id}` };
      if (opts.mode === "autonomous" && b.flags.includes("possible-duplicate")) return { ...base, needsPerson: true, title: `Held ${name} ${b.invoiceNumber}, ${usd(b.total)}`, why: `Same vendor, amount and dates as ${b.duplicateOf ?? "an earlier invoice"}` };
      const schedule = scheduleFor(b);
      if (opts.mode === "autonomous" && schedule) return { ...base, title: `Drafted ${name} ${b.invoiceNumber}, ${usd(b.total)}`, why: `Attached to ${name}'s recurring schedule ${schedule}` };
      if (!b.vendorId) return { ...base, needsPerson: true, title: `Drafted ${b.invoiceNumber}, ${usd(b.total)}`, why: "Sender isn't a vendor yet" };
      return { ...base, title: `Drafted ${name} ${b.invoiceNumber}, ${usd(b.total)}`, why: opts.mode === "autonomous" ? `Vendor matched by sender and remit-to address · ${b.lineItems.length} line ${b.lineItems.length === 1 ? "item" : "items"} read` : "Fixed rules: vendor matched by sender address" };
    });
}

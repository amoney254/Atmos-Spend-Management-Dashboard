// Smart approval summaries: one line on each invoice so an approver can decide
// quickly. Rules over the demo data (vendor history, flags, the three-way
// match), not a language model.

import { formatCurrency } from "@/lib/format";
import type { Bill, MissingItem } from "@/lib/types";

export type BillSummary = {
  tone: "ok" | "warn";
  /** "Looks fine to approve" or "Check before approving". */
  verdict: string;
  /** "Normal for Sysco: 4% above its usual $15.2k". */
  headline: string;
  /** Supporting points, most important first. */
  points: string[];
  /** Headline and the first point, for a table row. */
  line: string;
};

const short = (v: number) => formatCurrency(v, { compact: true }).replace(/K$/, "k");

const MISSING: Record<MissingItem, string> = {
  "missing-po": "No purchase order attached",
  "missing-w9": "Vendor W-9 is missing",
  "missing-receipt-of-goods": "Goods not marked as received yet",
  "missing-coi": "Vendor insurance certificate is missing",
};

export function summarizeBill(bill: Bill, allBills: Bill[], vendorName: string): BillSummary {
  const warn: string[] = [];
  const good: string[] = [];

  // Compared with this vendor's other invoices.
  const peers = allBills.filter((b) => b.vendorId && b.vendorId === bill.vendorId && b.id !== bill.id && b.status !== "void" && b.status !== "draft");
  let headline: string;
  let unusual = false;
  if (peers.length >= 2) {
    const avg = peers.reduce((s, b) => s + b.total, 0) / peers.length;
    const diff = avg > 0 ? ((bill.total - avg) / avg) * 100 : 0;
    const pct = `${Math.round(Math.abs(diff))}%`;
    // Big jumps read better as a multiple: "3.2× its usual $2.9k".
    const above = diff >= 100 ? `${(bill.total / avg).toFixed(1)}× its usual ${short(avg)}` : `${pct} above its usual ${short(avg)}`;
    if (Math.abs(diff) <= 15) headline = `Normal for ${vendorName}: ${diff >= 0 ? `${pct} above` : `${pct} below`} its usual ${short(avg)}`;
    else if (diff > 0) {
      headline = `Higher than usual for ${vendorName}: ${above}`;
      unusual = diff > 30;
    } else headline = `Lower than usual for ${vendorName}: ${pct} below its usual ${short(avg)}`;
  } else {
    headline = peers.length === 1 ? `Second invoice from ${vendorName}` : `First invoice from ${vendorName}`;
  }

  // Flags.
  if (bill.flags.includes("possible-duplicate")) {
    const dup = bill.duplicateOf ? allBills.find((b) => b.id === bill.duplicateOf) : undefined;
    warn.push(dup ? `Looks like a duplicate of ${dup.invoiceNumber || "another invoice"} (${short(dup.total)})` : "Looks like a possible duplicate");
  }
  if (bill.flags.includes("bank-details-changed")) warn.push("Vendor's bank details changed recently: confirm by phone before paying");
  for (const m of bill.missingItems) warn.push(MISSING[m]);

  // Three-way match.
  const m = bill.threeWayMatch;
  if (m.po) {
    const diffPo = m.po.amount > 0 ? ((bill.total - m.po.amount) / m.po.amount) * 100 : 0;
    if (Math.abs(diffPo) <= 1) good.push(`Matches PO ${m.po.number}`);
    else if (diffPo > 0) (diffPo > 2 ? warn : good).push(`${Math.round(diffPo)}% over PO ${m.po.number} (${short(m.po.amount)})`);
    else good.push(`${Math.round(Math.abs(diffPo))}% under PO ${m.po.number}`);
  }
  if (m.receiving) {
    if (m.receiving.received < m.receiving.ordered) warn.push(`Only ${m.receiving.received} of ${m.receiving.ordered} ${m.receiving.unit} received`);
    else good.push("Everything ordered was received");
  }
  if (unusual) warn.unshift("Amount is well above this vendor's normal range");

  const tone = warn.length ? "warn" : "ok";
  const points = [...warn, ...good];
  return {
    tone,
    verdict: tone === "warn" ? "Check before approving" : "Looks fine to approve",
    headline,
    points,
    line: points.length ? `${headline} · ${points[0]}` : headline,
  };
}

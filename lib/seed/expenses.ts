import type { Expense, ExpensePolicy, PerDiem, PropertyCode, ReceiptInboxItem, ReimbursementBatch } from "@/lib/types";
import { addDays, diffDays, type ISODate } from "@/lib/dates";
import { fromCents, toCents } from "@/lib/logic/money";
import { mulberry32, pick, range, rangeInt } from "./rng";
import { CARD_TRANSACTIONS, CARDHOLDERS } from "./card";
import { TODAY } from "./now";
import { STIPENDS, batchIdFor, stipendPayDates } from "./stipends";

// ~120 expenses: card transactions employees coded into expense reports,
// plus out-of-pocket purchases reimbursed by ACH in weekly batches.

const rng = mulberry32(8_080);

export const EXPENSE_POLICIES: ExpensePolicy[] = [
  { category: "Meals", limit: 75, receiptThreshold: 25, allowed: true },
  { category: "Mileage", limit: 250, receiptThreshold: 0, allowed: true },
  { category: "Parking", limit: 60, receiptThreshold: 25, allowed: true },
  { category: "Supplies", limit: 500, receiptThreshold: 25, allowed: true },
  { category: "Training", limit: 1_500, receiptThreshold: 25, allowed: true },
  { category: "Travel", limit: 1_200, receiptThreshold: 25, allowed: true },
  { category: "Entertainment", limit: 0, receiptThreshold: 0, allowed: false },
  { category: "Lodging", limit: 250, receiptThreshold: 25, allowed: true },
  { category: "Food and beverage", limit: 2_500, receiptThreshold: 75, allowed: true },
  { category: "Maintenance and repairs", limit: 2_000, receiptThreshold: 75, allowed: true },
  { category: "Office supplies", limit: 650, receiptThreshold: 75, allowed: true },
];

export const PER_DIEMS: PerDiem[] = [
  { city: "New York, NY", lodging: 286, meals: 79 },
  { city: "Boston, MA", lodging: 255, meals: 79 },
  { city: "Charleston, SC", lodging: 196, meals: 74 },
  { city: "Miami Beach, FL", lodging: 214, meals: 74 },
  { city: "Nashville, TN", lodging: 216, meals: 74 },
  { city: "Chicago, IL", lodging: 205, meals: 79 },
  { city: "Austin, TX", lodging: 192, meals: 74 },
  { city: "Denver, CO", lodging: 199, meals: 79 },
  { city: "San Francisco, CA", lodging: 272, meals: 79 },
  { city: "Los Angeles, CA", lodging: 191, meals: 79 },
  { city: "San Diego, CA", lodging: 198, meals: 74 },
  { city: "Seattle, WA", lodging: 226, meals: 79 },
];

const OOP: [string, string, [number, number]][] = [
  ["Uber", "Travel", [14, 68]],
  ["Lyft", "Travel", [12, 54]],
  ["SpotHero", "Parking", [18, 64]],
  ["Shake Shack", "Meals", [14, 58]],
  ["Sweetgreen", "Meals", [12, 46]],
  ["Starbucks", "Meals", [6, 28]],
  ["Target", "Supplies", [18, 320]],
  ["CVS", "Supplies", [8, 90]],
  ["Delta Air Lines", "Travel", [210, 780]],
  ["Amtrak", "Travel", [64, 240]],
  ["Coursera", "Training", [49, 399]],
  ["ServSafe", "Training", [36, 180]],
  ["Mileage reimbursement", "Mileage", [18, 140]],
  ["Topgolf", "Entertainment", [120, 420]],
];

const policyFor = (category: string) => EXPENSE_POLICIES.find((p) => p.category === category);

function policyStatus(category: string, amount: number, receipt: boolean): Expense["policyStatus"] {
  const policy = policyFor(category);
  if (policy && !policy.allowed) return "category-not-allowed";
  if (!receipt && amount > (policy?.receiptThreshold ?? 75)) return "missing-receipt";
  if (policy && policy.limit > 0 && amount > policy.limit) return "over-limit";
  return "within-policy";
}

/** Reimbursement batches go out by ACH every Friday. */
function batchDateFor(submitted: ISODate): ISODate {
  let d = addDays(submitted, 3);
  while (new Date(`${d}T00:00:00Z`).getUTCDay() !== 5) d = addDays(d, 1);
  return d;
}

function build(): Expense[] {
  const out: Expense[] = [];
  const holders = CARDHOLDERS.filter((h) => h.role !== "General Manager").slice(0, 24);
  // Card-sourced: one in ~12 card transactions by these holders.
  const holderIds = new Set(holders.map((h) => h.id));
  const cardTxns = CARD_TRANSACTIONS.filter((t) => holderIds.has(t.cardholderId) && t.status !== "declined" && t.propertyCode !== "GROUP" && !t.cardId.startsWith("VC-")).filter((_, i) => i % 6 === 0).slice(0, 72);
  for (const t of cardTxns) {
    const receipt = t.receipt ? "attached" : "missing";
    out.push({
      id: "",
      employeeId: t.cardholderId,
      employeeName: t.cardholderName,
      merchant: t.merchant,
      amount: t.amount,
      date: t.date,
      category: t.category,
      propertyCode: t.propertyCode as PropertyCode,
      source: "card",
      cardTransactionId: t.id,
      receipt,
      policyStatus: policyStatus(t.category, t.amount, receipt === "attached"),
      reportId: `ER-${t.date.slice(5, 7)}${String(holders.findIndex((h) => h.id === t.cardholderId) + 10).padStart(2, "0")}`,
      memo: t.memo ?? "",
      approvalStatus: diffDays(t.date, TODAY) > 10 ? "approved" : "submitted",
    });
  }
  // Out-of-pocket.
  for (let i = 0; i < 48; i++) {
    const h = holders[i % holders.length];
    const [merchant, category, [lo, hi]] = pick(rng, OOP);
    const date = addDays(TODAY, -rangeInt(rng, 0, 80));
    const amount = Math.round(range(rng, lo, hi) * 100) / 100;
    const receipt = rng() < 0.88 ? "attached" : "missing";
    const status = policyStatus(category, amount, receipt === "attached");
    const age = diffDays(date, TODAY);
    const reimbursable = status === "within-policy" || status === "over-limit";
    const submitted = addDays(date, rangeInt(rng, 0, 3));
    const batchDate = batchDateFor(submitted);
    let reimbursement: Expense["reimbursement"];
    if (!reimbursable) reimbursement = { status: "submitted", date: null, batchId: null };
    else if (batchDate < TODAY) reimbursement = { status: "paid", date: batchDate, batchId: `RB-${batchDate.replaceAll("-", "").slice(2)}` };
    else if (age > 2) reimbursement = { status: "approved", date: batchDate, batchId: `RB-${batchDate.replaceAll("-", "").slice(2)}` };
    else reimbursement = { status: "submitted", date: null, batchId: null };
    out.push({
      id: "",
      employeeId: h.id,
      employeeName: h.name,
      merchant,
      amount,
      date,
      category,
      propertyCode: h.property as PropertyCode,
      source: "out-of-pocket",
      receipt,
      policyStatus: status,
      reportId: `ER-${date.slice(5, 7)}${String((i % holders.length) + 10).padStart(2, "0")}`,
      memo: category === "Mileage" ? "Site visit between properties" : category === "Training" ? "Food safety certification" : `${category} · ${merchant}`,
      approvalStatus: reimbursement.status === "submitted" ? "submitted" : "approved",
      reimbursement,
    });
  }
  const numbered = out.sort((a, b) => b.date.localeCompare(a.date)).map((e, i) => ({ ...e, id: `E-${String(1200 - i)}` }));
  // Expenses the policy demo and tests rely on (see lib/seed/policy-context.ts).
  const demo: Expense[] = [
    { id: "E-7001", employeeId: "u-theo", employeeName: "Theo Grant", merchant: "Carbone", amount: 92.0, date: "2026-10-06", category: "Meals", propertyCode: "BOS-HBR", source: "out-of-pocket", receipt: "attached", policyStatus: "within-policy", reportId: "ER-1031", memo: "Dinner while working at Hotelify Midtown", approvalStatus: "submitted", reimbursement: { status: "submitted", date: null, batchId: null } },
    { id: "E-7002", employeeId: "u-renee", employeeName: "Renee Alvarez", merchant: "The Post Oak Hotel", amount: 289.0, date: "2026-10-07", category: "Lodging", propertyCode: "AUS-CON", source: "out-of-pocket", receipt: "attached", policyStatus: "within-policy", reportId: "ER-1032", memo: "Overnight in Houston for the owners meeting", approvalStatus: "submitted", reimbursement: { status: "submitted", date: null, batchId: null } },
    { id: "E-7003", employeeId: "u-jordan", employeeName: "Jordan Okafor", merchant: "AICPA Learning", amount: 640.0, date: "2026-10-01", category: "Training", propertyCode: "ORD-APT", source: "out-of-pocket", receipt: "attached", policyStatus: "within-policy", reportId: "ER-1001", memo: "Accounts payable certification", approvalStatus: "approved", reimbursement: { status: "approved", date: "2026-10-23", batchId: null } },
  ];
  // A recurring charge Chef Ortiz coded into an expense report.
  const sirius = CARD_TRANSACTIONS.find((t) => t.merchant === "SiriusXM for Business" && t.date === "2026-10-14");
  if (sirius) demo.push({ id: "E-7004", employeeId: sirius.cardholderId, employeeName: sirius.cardholderName, merchant: sirius.merchant, amount: sirius.amount, date: sirius.date, category: sirius.category, propertyCode: sirius.propertyCode as PropertyCode, source: "card", cardTransactionId: sirius.id, receipt: "attached", policyStatus: "within-policy", reportId: "ER-1011", memo: "Kitchen and lobby music", approvalStatus: "submitted" });
  return [...demo, ...numbered].sort((a, b) => b.date.localeCompare(a.date));
}

export const EXPENSES: Expense[] = build();

export const REIMBURSEMENT_BATCHES: ReimbursementBatch[] = (() => {
  const map = new Map<string, ReimbursementBatch>();
  for (const e of EXPENSES) {
    const r = e.reimbursement;
    if (!r?.batchId || !r.date) continue;
    const b = map.get(r.batchId) ?? { id: r.batchId, achDate: r.date, status: r.date < TODAY ? "paid" : "scheduled", expenseIds: [], total: 0 };
    b.expenseIds.push(e.id);
    b.total = fromCents(toCents(b.total) + toCents(e.amount));
    map.set(r.batchId, b);
  }
  // Stipends ride the first batch of each month.
  for (const st of STIPENDS) {
    for (const achDate of stipendPayDates(st)) {
      const id = batchIdFor(achDate);
      const b = map.get(id) ?? { id, achDate, status: achDate < TODAY ? "paid" : "scheduled", expenseIds: [], total: 0 };
      b.stipends = [...(b.stipends ?? []), ...st.recipients.map((r) => ({ stipendId: st.id, name: st.name, employeeId: r.employeeId, employeeName: r.employeeName, amount: st.perPerson }))];
      b.total = fromCents(toCents(b.total) + toCents(st.perPerson) * st.recipients.length);
      map.set(id, b);
    }
  }
  return [...map.values()].sort((a, b) => b.achDate.localeCompare(a.achDate));
})();

export const RECEIPTS: ReceiptInboxItem[] = (() => {
  const recent = CARD_TRANSACTIONS.filter((t) => t.status !== "declined" && diffDays(t.date, TODAY) <= 12);
  const items: ReceiptInboxItem[] = [];
  for (let i = 0; i < 18; i++) {
    const t = recent[(i * 23 + 5) % recent.length];
    const matched = i % 3 !== 2;
    items.push({
      id: `R-${String(400 + i)}`,
      fileName: `${t.merchant.replace(/[^A-Za-z0-9]+/g, "-").toLowerCase()}-${t.date}.jpg`,
      uploadedBy: t.cardholderName,
      uploadedAt: `${t.date}T${t.time}:00-04:00`,
      merchant: t.merchant,
      amount: matched ? t.amount : Math.round(t.amount * 0.97 * 100) / 100,
      date: t.date,
      matchedTransactionId: matched ? t.id : null,
    });
  }
  return items;
})();

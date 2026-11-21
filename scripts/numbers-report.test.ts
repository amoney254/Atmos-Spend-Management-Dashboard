// Headline figures for design/NUMBERS.md. Run: npx vitest run scripts/numbers-report.test.ts
// (prints a JSON report; asserts nothing).
import { it } from "vitest";
import { writeFileSync } from "node:fs";
import { PROPERTIES } from "@/lib/seed/properties";
import { REVENUE_BY_MONTH } from "@/lib/seed/revenue";
import { CARD_TRANSACTIONS, CARD_STATEMENTS } from "@/lib/seed/card";
import { BILLS, VENDORS } from "@/lib/seed/bills";
import { VIRTUAL_ACCOUNTS, operatingCashOutNext4Weeks, PAYROLL_PER_RUN } from "@/lib/seed/banking";
import { CARD_LIMIT, FLEXPAY_LIMIT } from "@/lib/config/credit";
import { loansFromBills } from "@/lib/data/flexpay";
import { flexPayOutstanding } from "@/lib/logic/flexpay";
import { allSpendRecords, rankVendors } from "@/lib/data/all-spend";
import { billCounts } from "@/lib/logic/spend";
import { addDays } from "@/lib/dates";
import { TODAY } from "@/lib/seed/now";
import { plannedRange } from "@/lib/seed/budget-plan";

const r0 = (n: number) => Math.round(n);
it("prints the headline numbers", () => {
  const rev2026 = PROPERTIES.reduce((s, p) => s + Object.entries(REVENUE_BY_MONTH[p.code]).filter(([m]) => m <= "2026-09").reduce((a, [, v]) => a + v, 0), 0);
  const revSep = PROPERTIES.reduce((s, p) => s + REVENUE_BY_MONTH[p.code]["2026-09"], 0);
  const rooms = PROPERTIES.reduce((s, p) => s + p.rooms, 0);
  const from = addDays(TODAY, -29);
  const vendorName = (id: string | null) => VENDORS.find((v) => v.id === id)?.name ?? "";
  const recs = allSpendRecords({ bills: BILLS, txns: CARD_TRANSACTIONS, vendorName }, from, TODAY);
  const card30 = recs.filter((r) => r.source === "card").reduce((s, r) => s + r.amount, 0);
  const inv30 = recs.filter((r) => r.source === "invoice").reduce((s, r) => s + r.amount, 0);
  const sepCard = CARD_TRANSACTIONS.filter((t) => t.status !== "declined" && t.date.startsWith("2026-09"));
  const sepBills = BILLS.filter((b) => billCounts(b) && b.invoiceDate.startsWith("2026-09"));
  const loans = loansFromBills(BILLS);
  const out = flexPayOutstanding(loans);
  const openStmt = CARD_STATEMENTS.find((s) => s.id === "S-2026-10")!;
  const sep = CARD_STATEMENTS.find((s) => s.id === "S-2026-09")!;
  const octCharges = CARD_TRANSACTIONS.filter((t) => t.status !== "declined" && t.date >= "2026-10-01");
  const awaiting = BILLS.filter((b) => b.status === "needs-approval");
  const op = VIRTUAL_ACCOUNTS.filter((a) => a.purpose === "operating");
  const cashBackYtd = CARD_TRANSACTIONS.filter((t) => t.status !== "declined" && t.date >= "2026-01-01").reduce((s, t) => s + t.cashBack, 0);
  const planSep = PROPERTIES.reduce((s, p) => s + plannedRange(p, "2026-09-01", "2026-09-30").invoices, 0);
  const planSepCard = PROPERTIES.reduce((s, p) => s + plannedRange(p, "2026-09-01", "2026-09-30").card, 0);
  const report = {
    planInvoicesSep: r0(planSep),
    planCardSep: r0(planSepCard),
    rooms,
    revenueSep2026: r0(revSep),
    revenueAnnualizedFromSep: r0(revSep * 12),
    revenueJanSep2026: r0(rev2026),
    cardLast30: r0(card30),
    invoicesLast30: r0(inv30),
    cardSepCount: sepCard.length,
    cardSep: r0(sepCard.reduce((s, t) => s + t.amount, 0)),
    avgTicketSep: r0(sepCard.reduce((s, t) => s + t.amount, 0) / sepCard.length),
    invoicesSepCount: sepBills.length,
    invoicesSep: r0(allSpendRecords({ bills: BILLS, txns: CARD_TRANSACTIONS, vendorName }, "2026-09-01", "2026-09-30").filter((r) => r.source === "invoice").reduce((s, r) => s + r.amount, 0)),
    cardSepOperating: r0(allSpendRecords({ bills: BILLS, txns: CARD_TRANSACTIONS, vendorName }, "2026-09-01", "2026-09-30").filter((r) => r.source === "card").reduce((s, r) => s + r.amount, 0)),
    cardTxnsTotal: CARD_TRANSACTIONS.length,
    billsTotal: BILLS.length,
    billStatuses: Object.fromEntries([...new Set(BILLS.map((b) => b.status))].map((s) => [s, BILLS.filter((b) => b.status === s).length])),
    awaitingApproval: awaiting.length,
    cardLimit: CARD_LIMIT,
    sepStatement: r0(sep.balance),
    sepDue: sep.dueDate,
    octDue: openStmt.dueDate,
    octChargesToDate: r0(octCharges.reduce((s, t) => s + t.amount, 0)),
    flexpayLimit: FLEXPAY_LIMIT,
    flexpayOutstanding: r0(out),
    flexpayUtil: Math.round((out / FLEXPAY_LIMIT) * 1000) / 10,
    cashBackYtdFromTxns: r0(cashBackYtd),
    cashBackRateSep: Math.round((sepCard.reduce((s, t) => s + t.cashBack, 0) / sepCard.reduce((s, t) => s + t.amount, 0)) * 10000) / 100,
    operatingTotal: r0(op.reduce((s, a) => s + a.balance, 0)),
    cashOutNext4Weeks: r0(op.reduce((s, a) => s + operatingCashOutNext4Weeks(a.propertyCode), 0)),
    coverageMin: Math.round(Math.min(...op.map((a) => a.balance / Math.max(1, operatingCashOutNext4Weeks(a.propertyCode)))) * 100) / 100,
    payrollPerRunTotal: r0(Object.values(PAYROLL_PER_RUN).reduce((a, b) => a + b, 0)),
    cardUtilAtSepClose: Math.round((sep.balance / CARD_LIMIT) * 1000) / 10,
    cardUtilOctProjected: Math.round(((octCharges.reduce((s, t) => s + t.amount, 0) / 19) * 31 / CARD_LIMIT) * 1000) / 10,
    invoicesPerHotelMonth: Math.round(sepBills.length / 12),
    topVendors: rankVendors(recs).slice(0, 8).map((v) => `${v.name} ${r0(v.total)}`),
    utilityVendors: [...new Set(BILLS.filter((b) => b.glAccount?.startsWith("63")).map((b) => vendorName(b.vendorId)))],
  };
  writeFileSync(process.env.NUMBERS_OUT ?? "numbers-report.json", JSON.stringify(report, null, 1));
});

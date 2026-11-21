// Update 5 §4: the demo is financially coherent. Every figure ties, within a
// cent, wherever it appears (design/NUMBERS.md lists the invariants).
import { describe, expect, it } from "vitest";
import { renderHook } from "@testing-library/react";
import { PROPERTIES } from "@/lib/seed/properties";
import { CARD_MONTHLY, CARD_STATEMENTS, CARD_TRANSACTIONS, CASH_BACK_ARCHIVE_2026, cardMonthTotal } from "@/lib/seed/card";
import { BILLS, VENDORS } from "@/lib/seed/bills";
import { SPEND_HISTORY, HISTORY_MONTHS, monthTotal } from "@/lib/seed/spend-history";
import { VIRTUAL_ACCOUNTS, operatingCashOutNext4Weeks, PAYROLL_PER_RUN } from "@/lib/seed/banking";
import { EXPENSES } from "@/lib/seed/expenses";
import { VENDOR_REQUESTS } from "@/lib/seed/vendor-requests";
import { CARD_LIMIT, CARD_SUB_LIMITS, FLEXPAY_LIMIT, FLEXPAY_RATES } from "@/lib/config/credit";
import { allSpendRecords, dailySeries, monthlySeries, splitTotals, weeklySeries } from "@/lib/data/all-spend";
import { loansFromBills } from "@/lib/data/flexpay";
import { flexPayOutstanding } from "@/lib/logic/flexpay";
import { waitingOnYou } from "@/lib/data/overview";
import { billsNeedingApprovalBy } from "@/lib/data/bills";
import { CURRENT_USER_ID } from "@/lib/data/users";
import { receiptAgentStats, median } from "@/lib/data/agents";
import { planFollowUps } from "@/lib/data/agent-plan";
import { useCardBalance } from "@/lib/stores/derived";
import { cashOutByOwner, cashOutFlows, weeklyCashOut } from "@/lib/data/cash";
import { autopayDate, statementDue } from "@/lib/logic/statement-dates";
import { addDays } from "@/lib/dates";
import { TODAY } from "@/lib/seed/now";
import { fromCents, toCents } from "@/lib/logic/money";

const cents = (xs: number[]) => xs.reduce((s, x) => s + toCents(x), 0);
const vendorName = (id: string | null) => VENDORS.find((v) => v.id === id)?.name ?? "";
const records = allSpendRecords({ bills: BILLS, txns: CARD_TRANSACTIONS, vendorName }, "2025-10-01", TODAY);
const posted = CARD_TRANSACTIONS.filter((t) => t.status !== "declined");

describe("1. every total equals the sum of its parts", () => {
  it("properties and Group sum to the group, month by month", () => {
    for (const m of HISTORY_MONTHS) {
      const owners = Object.values(SPEND_HISTORY).map((rows) => rows.find((r) => r.month === m)!);
      const group = monthlySeries(SPEND_HISTORY, records, null, TODAY).find((b) => b.key === m)!;
      expect(toCents(group.card)).toBe(cents(owners.map((o) => o.card)));
      expect(toCents(group.invoices)).toBe(cents(owners.map((o) => o.bills)));
    }
  });

  it("departments sum to each month's total", () => {
    for (const rows of Object.values(SPEND_HISTORY))
      for (const r of rows) expect(cents(Object.values(r.byDepartment).map((v) => v ?? 0))).toBe(toCents(monthTotal(r)));
  });

  it("card + invoices = all spend", () => {
    const t = splitTotals(records);
    expect(toCents(t.total)).toBe(toCents(t.card) + toCents(t.invoices));
  });

  it("days → weeks → months", () => {
    const days = dailySeries(records, TODAY);
    const weeks = weeklySeries(records, TODAY);
    // Each full week inside the 30 days equals the sum of its days.
    for (const w of weeks.filter((w) => w.start >= days[0].start && w.end <= TODAY)) {
      const inWeek = days.filter((d) => d.start >= w.start && d.start <= w.end);
      expect(toCents(w.total)).toBe(cents(inWeek.map((d) => d.total)));
    }
    // Month to date equals the sum of its days.
    const oct = monthlySeries(SPEND_HISTORY, records, null, TODAY).at(-1)!;
    const octDays = days.filter((d) => d.start >= "2026-10-01");
    expect(toCents(oct.total)).toBe(cents(octDays.map((d) => d.total)));
  });

  it("transactions → statements → year to date", () => {
    for (const s of CARD_STATEMENTS.filter((s) => s.periodStart >= "2026-08-01")) {
      const inPeriod = posted.filter((t) => t.date >= s.periodStart && t.date <= s.periodEnd);
      expect(toCents(s.balance)).toBe(cents(inPeriod.map((t) => t.amount)));
      expect(toCents(s.cashBack)).toBe(cents(inPeriod.map((t) => t.cashBack)));
    }
    // Each statement equals the month's per-owner table (which the 13-month charts use).
    for (const s of CARD_STATEMENTS) expect(toCents(s.balance)).toBe(toCents(cardMonthTotal(s.periodStart.slice(0, 7)).balance));
    // Year to date = Jan–Apr archive + closed statements + this cycle = the sum of the months.
    const closed = CARD_STATEMENTS.filter((s) => s.status === "paid" && s.periodStart >= "2026-01-01");
    const thisCycle = posted.filter((t) => t.date >= "2026-10-01").reduce((s, t) => s + toCents(t.cashBack), 0);
    const ytd = toCents(CASH_BACK_ARCHIVE_2026) + cents(closed.map((s) => s.cashBack)) + thisCycle;
    const months = ["2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10"];
    expect(ytd).toBe(cents(months.map((m) => cardMonthTotal(m).cashBack)));
  });
});

describe("2. the same figure shows the same value everywhere", () => {
  it("the card balance equals the open statement's charges, and Credit's used", () => {
    const { result } = renderHook(() => useCardBalance());
    const oct = posted.filter((t) => t.date >= "2026-10-01");
    expect(toCents(result.current.balance)).toBe(cents(oct.map((t) => t.amount)));
    expect(toCents(result.current.balance)).toBe(toCents(CARD_MONTHLY && cardMonthTotal("2026-10").balance));
  });

  it("monthly card spend on the charts equals the statements", () => {
    const series = monthlySeries(SPEND_HISTORY, records, null, TODAY);
    for (const s of CARD_STATEMENTS.filter((s) => s.status === "paid")) {
      const bucket = series.find((b) => b.key === s.periodStart.slice(0, 7))!;
      expect(toCents(bucket.card)).toBe(toCents(s.balance));
    }
  });
});

describe("3. statement math", () => {
  it("balance = posted + pending, available = limit − balance", () => {
    const { result } = renderHook(() => useCardBalance());
    const oct = posted.filter((t) => t.date >= "2026-10-01");
    const pending = oct.filter((t) => t.status === "pending");
    const cleared = oct.filter((t) => t.status === "cleared");
    expect(toCents(result.current.balance)).toBe(cents(cleared.map((t) => t.amount)) + cents(pending.map((t) => t.amount)));
    expect(toCents(result.current.pending)).toBe(cents(pending.map((t) => t.amount)));
    expect(toCents(result.current.available)).toBe(toCents(CARD_LIMIT) - toCents(result.current.balance));
  });

  it("the September statement equals September card spend, paid by autopay on Oct 18, due Oct 21", () => {
    const sep = CARD_STATEMENTS.find((s) => s.id === "S-2026-09")!;
    expect(toCents(sep.balance)).toBe(cents(posted.filter((t) => t.date.startsWith("2026-09")).map((t) => t.amount)));
    expect(sep.dueDate).toBe("2026-10-21");
    expect(sep.paidDate).toBe("2026-10-18");
    expect(sep.paidDate).toBe(autopayDate("2026-09"));
    expect(sep.status).toBe("paid");
    const oct = CARD_STATEMENTS.find((s) => s.id === "S-2026-10")!;
    expect(oct.dueDate).toBe("2026-11-21");
    expect(oct.dueDate).toBe(statementDue("2026-10"));
  });

  it("utilization at statement close sits between 35% and 65%", () => {
    const sep = CARD_STATEMENTS.find((s) => s.id === "S-2026-09")!;
    expect(sep.balance / CARD_LIMIT).toBeGreaterThanOrEqual(0.35);
    expect(sep.balance / CARD_LIMIT).toBeLessThanOrEqual(0.65);
  });

  it("property sub-limits and Group sum to the card limit", () => {
    expect(Object.values(CARD_SUB_LIMITS).reduce((a, b) => a + b, 0)).toBe(CARD_LIMIT);
  });
});

describe("4. FlexPay and bank balances", () => {
  it("outstanding FlexPay sits at 30–60% of the limit, with exact fees", () => {
    const loans = loansFromBills(BILLS);
    const out = flexPayOutstanding(loans);
    expect(out / FLEXPAY_LIMIT).toBeGreaterThanOrEqual(0.3);
    expect(out / FLEXPAY_LIMIT).toBeLessThanOrEqual(0.6);
    for (const l of loans) expect(toCents(l.fee)).toBe(Math.round(toCents(l.amount) * FLEXPAY_RATES[l.term]));
  });

  it("each Operating account covers at least 1.2× its next 4 weeks of cash out; Payroll holds about one run", () => {
    for (const a of VIRTUAL_ACCOUNTS.filter((a) => a.purpose === "operating")) {
      const out = operatingCashOutNext4Weeks(a.propertyCode);
      if (out > 0) expect(a.balance / out).toBeGreaterThanOrEqual(1.2);
    }
    for (const a of VIRTUAL_ACCOUNTS.filter((a) => a.purpose === "payroll")) {
      const run = PAYROLL_PER_RUN[a.propertyCode as keyof typeof PAYROLL_PER_RUN];
      expect(a.balance / run).toBeGreaterThanOrEqual(0.9);
      expect(a.balance / run).toBeLessThanOrEqual(1.2);
    }
  });
});

describe("4b. cash out agrees everywhere", () => {
  it("Overview weekly chart, Payments Out tiles and chart, and the by-property totals are one figure", () => {
    const { result } = renderHook(() => useCardBalance());
    const loans = loansFromBills(BILLS);
    const due = { amount: result.current.balance, dueDate: result.current.paysOn, shareByProperty: result.current.shareByProperty };
    const owners = [...PROPERTIES.map((p) => p.code), "GROUP" as const];
    const byOwner = cashOutByOwner(cashOutFlows(BILLS, loans, due), owners, 4);
    const weeks = weeklyCashOut(BILLS, loans, due, null, 6).slice(0, 4);
    expect(cents(byOwner.map((o) => o.total))).toBe(cents(weeks.map((w) => w.cashOut)));
    for (const w of weeks) expect(toCents(w.cashOut)).toBe(toCents(w.ach) + toCents(w.flexpayRepayments) + toCents(w.cardStatement));
    // With a property scope, each property's share sums back to the group (allocated invoices split by share).
    const scoped = PROPERTIES.map((p) => weeklyCashOut(BILLS, loans, due, p.code, 4));
    const groupOnly = byOwner.find((o) => o.owner === "GROUP")!;
    void groupOnly;
    for (let i = 0; i < 4; i++) expect(Math.abs(cents(scoped.map((s) => s[i].cashOut)) - toCents(weeks[i].cashOut))).toBeLessThanOrEqual(PROPERTIES.length);
  });
});

describe("realism: Hotelify's size", () => {
  const sep = records.filter((r) => r.date.startsWith("2026-09"));
  it("card is ≈ $0.85–1.3M a month and invoices ≈ $4.5–5.5M", () => {
    const card = sep.filter((r) => r.source === "card").reduce((s, r) => s + r.amount, 0);
    const inv = sep.filter((r) => r.source === "invoice").reduce((s, r) => s + r.amount, 0);
    expect(card).toBeGreaterThan(850_000);
    expect(card).toBeLessThan(1_300_000);
    expect(inv).toBeGreaterThan(4_500_000);
    expect(inv).toBeLessThan(5_500_000);
  });

  it("averages a $250–600 card ticket and 2,000–3,500 charges a month", () => {
    const charges = posted.filter((t) => t.date.startsWith("2026-09"));
    const avg = charges.reduce((s, t) => s + t.amount, 0) / charges.length;
    expect(avg).toBeGreaterThan(250);
    expect(avg).toBeLessThan(600);
    expect(charges.length).toBeGreaterThan(2_000);
    expect(charges.length).toBeLessThan(3_500);
  });

  it("has 60–100 invoices per hotel a month and a regional electric utility per city", () => {
    const sepBills = BILLS.filter((b) => b.invoiceDate.startsWith("2026-09") && b.status !== "void" && b.propertyCode);
    for (const p of PROPERTIES) {
      const n = sepBills.filter((b) => b.propertyCode === p.code).length;
      expect(n).toBeGreaterThan(40);
      expect(n).toBeLessThan(160);
    }
    expect(sepBills.length / PROPERTIES.length).toBeGreaterThanOrEqual(60);
    expect(sepBills.length / PROPERTIES.length).toBeLessThanOrEqual(105);
    const utilities = BILLS.filter((b) => b.glAccount === "6310" && b.propertyCode);
    const byVendor = new Map<string, Set<string>>();
    for (const b of utilities) byVendor.set(vendorName(b.vendorId), new Set([...(byVendor.get(vendorName(b.vendorId)) ?? []), b.propertyCode!]));
    for (const [, props] of byVendor) expect(props.size).toBe(1);
  });

  it("keeps each property's cost per occupied room within ±10% of budget (September)", () => {
    for (const p of PROPERTIES) {
      const sepRow = SPEND_HISTORY[p.code].find((r) => r.month === "2026-09")!;
      const orn = (p.rooms * 30 * p.occupancyByMonth["2026-09"]) / 100;
      const budget = Object.values(p.budgetCostPerOccupiedRoom).reduce((a, b) => a + (b ?? 0), 0);
      const actual = (sepRow.bills + sepRow.card) / orn;
      expect(actual / budget).toBeGreaterThan(0.9);
      expect(actual / budget).toBeLessThan(1.1);
    }
  });

  it("lands blended cash back near 1.8% with most card spend in the hotel-operations tier", () => {
    const sepTx = posted.filter((t) => t.date.startsWith("2026-09"));
    const amount = sepTx.reduce((s, t) => s + t.amount, 0);
    const ops = sepTx.filter((t) => t.cashBackRate >= 0.02).reduce((s, t) => s + t.amount, 0);
    expect(ops / amount).toBeGreaterThan(0.68);
    expect(ops / amount).toBeLessThan(0.82);
    const rate = sepTx.reduce((s, t) => s + t.cashBack, 0) / amount;
    expect(rate).toBeGreaterThan(0.0165);
    expect(rate).toBeLessThan(0.019);
  });
});

describe("5. counts match their lists", () => {
  it("Needs you counts match the underlying lists", () => {
    const items = waitingOnYou({ bills: BILLS, requests: VENDOR_REQUESTS, txns: CARD_TRANSACTIONS, userId: CURRENT_USER_ID, scope: null, monthStart: "2026-10-01" });
    expect(items.find((i) => i.key === "bills")!.count).toBe(billsNeedingApprovalBy(BILLS, CURRENT_USER_ID).length);
    expect(items.find((i) => i.key === "drafts")!.count).toBe(BILLS.filter((b) => b.status === "draft").length);
    expect(items.find((i) => i.key === "vendors")!.count).toBe(VENDOR_REQUESTS.filter((r) => r.status === "pending").length);
  });
});

describe("6. agent metrics match the follow-up records", () => {
  it("receipts collected, being collected and median time", () => {
    const f = planFollowUps(CARD_TRANSACTIONS, EXPENSES, {});
    const stats = receiptAgentStats(f, "2026-10");
    const collected = f.filter((x) => x.status === "received" && x.receivedAt && new Date(x.receivedAt).toISOString().startsWith("2026-10"));
    expect(stats.collected).toBe(collected.length);
    const hours = collected.map((x) => (Date.parse(x.receivedAt!) - Date.parse(x.subject.postedAt)) / 3_600_000);
    expect(stats.medianHours).toBe(median(hours));
    expect(f.filter((x) => x.status === "waiting").length).toBeGreaterThan(0);
  });
});

void fromCents;
void addDays;

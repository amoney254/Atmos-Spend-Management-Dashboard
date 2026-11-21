"use client";

import { useMemo } from "react";
import type { Property, PropertyCode } from "@/lib/types";
import { addDays, type ISODate } from "@/lib/dates";
import { TODAY } from "@/lib/seed/now";
import { PROPERTIES } from "@/lib/data/properties";
import { CLOSED_MONTH, MONTH_START, PRIOR_MONTH, addSeries, dailySpend, paceSeries, budgetPerOccupiedRoom, costPerOccupiedRoom, historyFor, historyTotals, needsAttention, occupiedRoomNights, records, spendOf, spendSeries, type AttentionItem, type PaceSeries, type SpendInputs, type SpendSeries } from "@/lib/data/property-spend";
import { monthTotal } from "@/lib/seed/spend-history";
import { useBills, useVendors } from "@/lib/stores/billpay-store";
import { useCardTxns } from "@/lib/stores/card-store";
import { useExpenses } from "@/lib/stores/expenses-store";
import { useCardPolicyResults, useExpensePolicyResults } from "@/lib/stores/policy-store";

/** Same day of last month: Sep 1 – Sep 19 when today is Oct 19. */
export const PRIOR_MONTH_START: ISODate = "2026-09-01";
export const PRIOR_MONTH_SAME_DAY: ISODate = addDays(PRIOR_MONTH_START, Number(TODAY.slice(8)) - 1);

export type PropertyRow = {
  p: Property;
  spendMtd: number;
  spendPrior: number;
  vsPriorPct: number;
  /** Occupied room nights in the last closed month (Sage Intacct). */
  nights: number;
  /** Operating spend in the last closed month, the numerator of cpor. */
  spendClosedMonth: number;
  /** Cost per occupied room for the last closed month. */
  cpor: number;
  budget: number;
  vsBudgetPct: number;
  series: SpendSeries;
  /** Daily spend, Oct 1 – today and Sep 1 – 30. */
  daily: { oct: number[]; sep: number[] };
  pace: PaceSeries;
  attention: AttentionItem[];
};

export function useSpendInputs(): SpendInputs {
  const bills = useBills();
  const txns = useCardTxns();
  const expenses = useExpenses();
  const vendors = useVendors();
  return useMemo(() => ({ bills, txns, expenses, vendors }), [bills, txns, expenses, vendors]);
}

export function useAttentionInputs() {
  const inputs = useSpendInputs();
  const txnPolicy = useCardPolicyResults();
  const expensePolicy = useExpensePolicyResults();
  return useMemo(() => ({ ...inputs, txnPolicy, expensePolicy }), [inputs, txnPolicy, expensePolicy]);
}

const pct = (a: number, b: number) => (b ? ((a - b) / b) * 100 : 0);

/** One row per property for the Properties list, plus Group-only costs for the total row. */
export function usePropertyRows() {
  const inputs = useAttentionInputs();
  return useMemo(() => {
    const mtd = records(inputs, MONTH_START, TODAY);
    const prior = records(inputs, PRIOR_MONTH_START, PRIOR_MONTH_SAME_DAY);
    const closed = records(inputs, CLOSED_MONTH.start, CLOSED_MONTH.end);
    const sepAll = records(inputs, PRIOR_MONTH.start, PRIOR_MONTH.end);
    const daily = (owner: PropertyCode | "GROUP") => ({ oct: dailySpend(mtd, owner, MONTH_START, TODAY), sep: dailySpend(sepAll, owner, PRIOR_MONTH.start, PRIOR_MONTH.end) });
    const rows: PropertyRow[] = PROPERTIES.map((p) => {
      const spendMtd = spendOf(mtd, p.code);
      const spendPrior = spendOf(prior, p.code);
      // Cost per occupied room uses the last closed month: occupancy comes from Sage Intacct statistics.
      const nights = occupiedRoomNights(p, CLOSED_MONTH.start, CLOSED_MONTH.end);
      const spendClosedMonth = spendOf(closed, p.code);
      const cpor = costPerOccupiedRoom(spendClosedMonth, nights);
      const budget = budgetPerOccupiedRoom(p);
      const history = historyFor(p.code).slice(1).map(monthTotal);
      const d = daily(p.code);
      return { p, spendMtd, spendPrior, vsPriorPct: pct(spendMtd, spendPrior), nights, spendClosedMonth, cpor, budget, vsBudgetPct: pct(cpor, budget), series: spendSeries(history, spendMtd), daily: d, pace: paceSeries(d.oct, d.sep), attention: needsAttention(p.code, inputs) };
    });
    const group = { mtd: spendOf(mtd, "GROUP"), prior: spendOf(prior, "GROUP"), closed: spendOf(closed, "GROUP"), history: historyFor("GROUP").slice(1).map(monthTotal), daily: daily("GROUP") };
    return { rows, group };
  }, [inputs]);
}

/** The total row over a set of property rows, with Group-only costs included. */
export function totalOf(rows: PropertyRow[], group: { mtd: number; prior: number; closed: number; history: number[]; daily: { oct: number[]; sep: number[] } }) {
  const codes = rows.map((r) => r.p.code as PropertyCode);
  const spendMtd = rows.reduce((s, r) => s + r.spendMtd, 0) + group.mtd;
  const spendPrior = rows.reduce((s, r) => s + r.spendPrior, 0) + group.prior;
  const nights = rows.reduce((s, r) => s + r.nights, 0);
  const budgetSpend = rows.reduce((s, r) => s + r.budget * r.nights, 0);
  const cpor = costPerOccupiedRoom(rows.reduce((s, r) => s + r.spendClosedMonth, 0) + group.closed, nights);
  const budget = nights ? Math.round((budgetSpend / nights) * 100) / 100 : 0;
  const history = historyTotals(codes).map((v, i) => v + group.history[i]);
  const oct = rows.reduce((s, r) => addSeries(s, r.daily.oct), group.daily.oct);
  const sep = rows.reduce((s, r) => addSeries(s, r.daily.sep), group.daily.sep);
  return { spendMtd, spendPrior, vsPriorPct: pct(spendMtd, spendPrior), nights, cpor, budget, vsBudgetPct: pct(cpor, budget), series: spendSeries(history, spendMtd), pace: paceSeries(oct, sep), attention: rows.reduce((s, r) => s + r.attention.length, 0) };
}

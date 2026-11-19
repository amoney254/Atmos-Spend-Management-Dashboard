"use client";

import { useMemo } from "react";
import type { CardTransaction, Expense, HistoryEntry } from "@/lib/types";
import type { PolicyClause, PolicyDocument, PolicyResult, PolicyScope } from "@/lib/policy/types";
import { LocalPolicyInterpreter } from "@/lib/policy/interpreter";
import { evaluate } from "@/lib/policy/evaluate";
import { buildPolicyContext, expenseItem, txnItem } from "@/lib/policy/context";
import { POLICY_VERSIONS } from "@/lib/seed/policies";
import { CALENDAR_TRIPS, ITEM_DETAILS, type CalendarTrip, type ItemDetails } from "@/lib/seed/policy-context";
import { CARD_TRANSACTIONS } from "@/lib/seed/card";
import { BASE_VENDORS } from "@/lib/seed/vendors";
import { EXPENSE_POLICIES } from "@/lib/seed/expenses";
import { actionTimestamp } from "@/lib/seed/clock";
import { addDays } from "@/lib/dates";
import { TODAY } from "@/lib/seed/now";
import { createStore } from "./create-store";
import { cardTxnsStore, useCardTxns } from "./card-store";
import { expensesStore, useExpenses } from "./expenses-store";

export const policyInterpreter = new LocalPolicyInterpreter({
  merchants: [...new Set([...CARD_TRANSACTIONS.map((t) => t.merchant), ...BASE_VENDORS.map((v) => v.name)])],
  categories: EXPENSE_POLICIES.map((p) => p.category),
});

export const policyVersionsStore = createStore<PolicyDocument[]>(POLICY_VERSIONS);
export const usePolicyVersions = policyVersionsStore.useStore;
export const detailsStore = createStore<Record<string, ItemDetails>>(ITEM_DETAILS);
export const tripsStore = createStore<CalendarTrip[]>(CALENDAR_TRIPS);
export const overridesStore = createStore<Record<string, { by: string; note: string; at: string }>>({});
export const policyHistoryStore = createStore<Record<string, HistoryEntry[]>>({});
export const usePolicyHistory = policyHistoryStore.useStore;

const SCOPE_NAME: Record<PolicyScope, string> = { card: "card policy", expense: "expense policy", approvals: "approval workflow" };
export const STATUS_WORDS: Record<PolicyResult["status"], string> = { within: "within policy", "needs-info": "needs information", outside: "outside policy", overridden: "reviewed" };

export function currentDoc(docs: PolicyDocument[], scope: PolicyScope): PolicyDocument {
  return docs.filter((d) => d.scope === scope).sort((a, b) => b.version - a.version)[0];
}

export function useCurrentPolicy(scope: PolicyScope) {
  const docs = usePolicyVersions();
  return useMemo(() => {
    const doc = currentDoc(docs, scope);
    return { doc, clauses: policyInterpreter.interpret(doc.text) };
  }, [docs, scope]);
}

/** Last 90 days of card transactions (declined excluded). */
export function cardItemsInWindow(txns: CardTransaction[]) {
  const from = addDays(TODAY, -89);
  return txns.filter((t) => t.status !== "declined" && t.date >= from);
}

export function evaluateTxns(txns: CardTransaction[], clauses: PolicyClause[], details: Record<string, ItemDetails>, trips: CalendarTrip[]): Map<string, PolicyResult> {
  const ctx = buildPolicyContext("card", { details, trips });
  return new Map(cardItemsInWindow(txns).map((t) => [t.id, evaluate(txnItem(t, details[t.id]), clauses, ctx)]));
}

export function evaluateExpenses(expenses: Expense[], clauses: PolicyClause[], details: Record<string, ItemDetails>, trips: CalendarTrip[]): Map<string, PolicyResult> {
  const ctx = buildPolicyContext("expense", { details, trips });
  return new Map(expenses.map((e) => [e.id, evaluate(expenseItem(e), clauses, ctx)]));
}

function applyOverrides(results: Map<string, PolicyResult>, overrides: Record<string, { by: string; note: string; at: string }>) {
  for (const [id, o] of Object.entries(overrides)) {
    const r = results.get(id);
    if (r && r.status === "outside") results.set(id, { ...r, status: "overridden", override: o });
  }
  return results;
}

export function useCardPolicyResults(): Map<string, PolicyResult> {
  const txns = useCardTxns();
  const { clauses } = useCurrentPolicy("card");
  const details = detailsStore.useStore();
  const trips = tripsStore.useStore();
  const overrides = overridesStore.useStore();
  return useMemo(() => applyOverrides(evaluateTxns(txns, clauses, details, trips), overrides), [txns, clauses, details, trips, overrides]);
}

export function useExpensePolicyResults(): Map<string, PolicyResult> {
  const expenses = useExpenses();
  const { clauses } = useCurrentPolicy("expense");
  const details = detailsStore.useStore();
  const trips = tripsStore.useStore();
  const overrides = overridesStore.useStore();
  return useMemo(() => applyOverrides(evaluateExpenses(expenses, clauses, details, trips), overrides), [expenses, clauses, details, trips, overrides]);
}

function log(itemId: string, entry: Omit<HistoryEntry, "timestamp">) {
  policyHistoryStore.setState((h) => ({ ...h, [itemId]: [{ ...entry, timestamp: actionTimestamp() }, ...(h[itemId] ?? [])] }));
}

/** Re-evaluates one item against the current policy right away and records it. */
export function recheck(itemId: string, scope: "card" | "expense") {
  const doc = currentDoc(policyVersionsStore.getState(), scope);
  const clauses = policyInterpreter.interpret(doc.text);
  const details = detailsStore.getState();
  const trips = tripsStore.getState();
  let result: PolicyResult | undefined;
  if (scope === "card") {
    const t = cardTxnsStore.getState().find((x) => x.id === itemId);
    if (t) result = evaluate(txnItem(t, details[t.id]), clauses, buildPolicyContext("card", { details, trips }));
  } else {
    const e = expensesStore.getState().find((x) => x.id === itemId);
    if (e) result = evaluate(expenseItem(e), clauses, buildPolicyContext("expense", { details, trips }));
  }
  if (result) log(itemId, { actor: "system", action: `Re-checked against ${SCOPE_NAME[scope]} v${doc.version}: ${STATUS_WORDS[result.status]}` });
}

export function setAttendees(itemId: string, attendees: string[], scope: "card" | "expense") {
  detailsStore.setState((d) => ({ ...d, [itemId]: { ...d[itemId], attendees } }));
  recheck(itemId, scope);
}

export function addCalendarTrip(trip: CalendarTrip, itemIds: string[], scope: "card" | "expense") {
  tripsStore.setState((t) => [...t, trip]);
  for (const id of itemIds) recheck(id, scope);
}

export function markReviewed(itemId: string, by: string, note: string) {
  const at = actionTimestamp();
  overridesStore.setState((o) => ({ ...o, [itemId]: { by, note, at } }));
  log(itemId, { actor: by, action: "Marked as reviewed", detail: note });
}

export function recordRequest(itemId: string, by: string, to: string, message: string) {
  log(itemId, { actor: by, action: `Requested information from ${to}`, detail: message });
}

/** Saves a new version. Returns it. */
export function savePolicyVersion(scope: PolicyScope, text: string, by: string): PolicyDocument {
  const current = currentDoc(policyVersionsStore.getState(), scope);
  const doc: PolicyDocument = { id: `${scope}-v${current.version + 1}`, scope, text, version: current.version + 1, editedBy: by, editedAt: actionTimestamp() };
  policyVersionsStore.setState((d) => [...d, doc]);
  return doc;
}

export function resetPolicyStores() {
  policyVersionsStore.reset();
  detailsStore.reset();
  tripsStore.reset();
  overridesStore.reset();
  policyHistoryStore.reset();
}

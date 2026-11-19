"use client";

import type { PropertyCode, RecurringItem } from "@/lib/types";
import { RECURRING_ITEMS } from "@/lib/seed/recurring";
import { SEED_NOW, TODAY } from "@/lib/seed/now";
import { USERS } from "@/lib/seed/users";
import { CURRENT_USER } from "@/lib/data/users";
import { fromCents, toCents } from "@/lib/logic/money";
import { recurringKey } from "@/lib/logic/recurring-detection";
import { money } from "@/lib/format";
import { cardsStore, updateCard, useCards } from "./card-store";
import { createStore } from "./create-store";

export const recurringStore = createStore<RecurringItem[]>(RECURRING_ITEMS);
/** Merchant-and-card keys marked "Not recurring"; detection skips them. */
export const dismissedRecurringStore = createStore<string[]>([]);

/** Recurring items, with each virtual card item paused while its card is frozen. */
export function useRecurringItems(): RecurringItem[] {
  const items = recurringStore.useStore();
  const cards = useCards();
  return items.map((i) => {
    if (i.source !== "virtual-card" || i.status === "ended") return i;
    const frozen = cards.find((c) => c.id === i.cardId)?.status === "frozen";
    return frozen === (i.status === "paused") ? i : { ...i, status: frozen ? "paused" : "active" };
  });
}
export const useDismissedRecurring = dismissedRecurringStore.useStore;

const now = () => SEED_NOW.toISOString();
const by = () => CURRENT_USER.name;

function patch(id: string, fn: (i: RecurringItem) => RecurringItem) {
  recurringStore.setState((items) => items.map((i) => (i.id === id ? fn(i) : i)));
}

function log(i: RecurringItem, text: string): RecurringItem["history"] {
  return [...i.history, { at: now(), by: by(), text }];
}

/** The recurring item a card charge belongs to, if any. */
export function recurringItemFor(items: RecurringItem[], merchant: string, cardId: string): RecurringItem | undefined {
  return items.find((i) => i.cardId === cardId && (i.source === "virtual-card" || i.name === merchant));
}

export function confirmRecurring(id: string) {
  patch(id, (i) => ({ ...i, confirmedBy: { name: by(), at: now() }, history: log(i, "Confirmed as recurring") }));
}

/** Removes a detected item and stops detecting that merchant on that card. */
export function markNotRecurring(id: string) {
  const item = recurringStore.getState().find((i) => i.id === id);
  if (!item || item.source !== "physical-card" || !item.cardId) return;
  dismissedRecurringStore.setState((keys) => [...keys, recurringKey(item.name, item.cardId!)]);
  recurringStore.setState((items) => items.filter((i) => i.id !== id));
}

export function markEnded(id: string, endedOn: string = TODAY) {
  patch(id, (i) => ({ ...i, status: "ended", endedOn, missedCharge: undefined, history: log(i, `Marked as ended on ${endedOn}`) }));
}

export function setCardFrozen(id: string, frozen: boolean) {
  const item = recurringStore.getState().find((i) => i.id === id);
  if (!item?.cardId) return;
  updateCard(item.cardId, { status: frozen ? "frozen" : "active" });
  patch(id, (i) => ({ ...i, history: log(i, frozen ? `Froze card •••• ${i.cardLast4}` : `Unfroze card •••• ${i.cardLast4}`) }));
}

export function setPerChargeCap(id: string, cap: number) {
  const item = recurringStore.getState().find((i) => i.id === id);
  if (!item?.cardId) return;
  const before = cardsStore.getState().find((c) => c.id === item.cardId)?.perChargeCap;
  updateCard(item.cardId, { perChargeCap: cap });
  patch(id, (i) => ({ ...i, history: log(i, `Changed per-charge cap${before !== undefined ? ` from ${money(before)}` : ""} to ${money(cap)}`) }));
}

const propertyOf = (employeeId: string): PropertyCode => {
  const scope = USERS.find((u) => u.id === employeeId)?.scope;
  return Array.isArray(scope) && scope.length ? scope[0] : "NYC-MID";
};

function withStipendTotals(i: RecurringItem, perPerson: number, employeeIds: string[]): RecurringItem {
  const total = fromCents(toCents(perPerson) * employeeIds.length);
  const splits = new Map<PropertyCode, number>();
  for (const e of employeeIds) splits.set(propertyOf(e), (splits.get(propertyOf(e)) ?? 0) + toCents(perPerson));
  return {
    ...i,
    perPersonAmount: perPerson,
    employeeIds,
    typicalAmount: total,
    nextExpected: { ...i.nextExpected, amount: total },
    allocation: { label: i.allocation?.label ?? "Portfolio · by recipient", splits: [...splits].map(([propertyCode, cents]) => ({ propertyCode, amount: fromCents(cents) })) },
  };
}

export function setStipendAmount(id: string, perPerson: number) {
  patch(id, (i) => ({ ...withStipendTotals(i, perPerson, i.employeeIds ?? []), history: log(i, `Changed amount from ${money(i.perPersonAmount ?? 0)} to ${money(perPerson)} a person`) }));
}

export function addStipendRecipient(id: string, employeeId: string) {
  const name = USERS.find((u) => u.id === employeeId)?.name ?? employeeId;
  patch(id, (i) => (i.employeeIds?.includes(employeeId) ? i : { ...withStipendTotals(i, i.perPersonAmount ?? 0, [...(i.employeeIds ?? []), employeeId]), history: log(i, `Added ${name}`) }));
}

export function removeStipendRecipient(id: string, employeeId: string) {
  const name = USERS.find((u) => u.id === employeeId)?.name ?? employeeId;
  patch(id, (i) => ({ ...withStipendTotals(i, i.perPersonAmount ?? 0, (i.employeeIds ?? []).filter((e) => e !== employeeId)), history: log(i, `Removed ${name}`) }));
}

export function endStipend(id: string, endDate: string) {
  patch(id, (i) => ({ ...i, status: "ended", endedOn: endDate, history: log(i, `Ended stipend, last payment before ${endDate}`) }));
}

export function resetRecurringStores() {
  recurringStore.reset();
  dismissedRecurringStore.reset();
}

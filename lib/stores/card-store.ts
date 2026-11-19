"use client";

import type { AtmosCard, CardTransaction, Department, PropertyOwner } from "@/lib/types";
import { CARDS, CARD_STATEMENTS, CARD_TRANSACTIONS } from "@/lib/seed/card";
import { createStore } from "./create-store";
import { TODAY } from "@/lib/seed/now";

export const cardsStore = createStore<AtmosCard[]>(CARDS);
export const cardTxnsStore = createStore<CardTransaction[]>(CARD_TRANSACTIONS);
export const statementsStore = createStore(CARD_STATEMENTS);

export const useCards = cardsStore.useStore;
export const useCardTxns = cardTxnsStore.useStore;
export const useStatements = statementsStore.useStore;

export function updateCard(id: string, patch: Partial<AtmosCard>) {
  cardsStore.setState((cs) => cs.map((c) => (c.id === id ? { ...c, ...patch } : c)));
}

export type IssueCardInput = Pick<AtmosCard, "cardholderId" | "cardholderName" | "type" | "monthlyLimit" | "allowedCategories" | "propertyCode" | "nickname"> &
  Partial<Pick<AtmosCard, "merchantLock" | "perChargeCap" | "frequency" | "expiry" | "allocation" | "glAccount" | "expectedNextCharge">>;

export function issueCard(input: IssueCardInput): AtmosCard {
  const cards = cardsStore.getState();
  const used = new Set(cards.map((c) => c.last4));
  let n = 1000 + ((cards.length * 7919) % 9000);
  while (used.has(String(n))) n = n + 1 > 9999 ? 1000 : n + 1;
  const prefix = input.type === "physical" ? "C" : "VC";
  const card: AtmosCard = { id: `${prefix}-${String(cards.length + 1).padStart(2, "0")}`, last4: String(n), status: "active", issuedAt: TODAY, ...input };
  cardsStore.setState((cs) => [...cs, card]);
  return card;
}

export function replaceCard(id: string): AtmosCard | null {
  const old = cardsStore.getState().find((c) => c.id === id);
  if (!old) return null;
  updateCard(id, { status: "closed" });
  return issueCard({
    cardholderId: old.cardholderId,
    cardholderName: old.cardholderName,
    type: old.type,
    monthlyLimit: old.monthlyLimit,
    allowedCategories: old.allowedCategories,
    propertyCode: old.propertyCode,
    nickname: old.nickname,
    merchantLock: old.merchantLock,
    perChargeCap: old.perChargeCap,
    frequency: old.frequency,
    expiry: old.expiry,
    allocation: old.allocation,
    glAccount: old.glAccount,
    expectedNextCharge: old.expectedNextCharge,
  });
}

export function updateTxn(id: string, patch: Partial<Pick<CardTransaction, "receipt" | "memo" | "glAccount" | "propertyCode" | "department">> & { department?: Department; propertyCode?: PropertyOwner }) {
  cardTxnsStore.setState((ts) => ts.map((t) => (t.id === id ? { ...t, ...patch } : t)));
}

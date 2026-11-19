import type { AtmosCard, CardTransaction } from "@/lib/types";
import { CARD_CATEGORIES, CASH_BACK_ARCHIVE_2026, KNOWN_MERCHANTS, OPEN_STATEMENT_ID } from "@/lib/seed/card";
import { sum } from "./bills";

export { CARD_CATEGORIES, CASH_BACK_ARCHIVE_2026, KNOWN_MERCHANTS, OPEN_STATEMENT_ID };

export type TxnItem = "receipt" | "memo" | "gl";

export function txnMissing(t: CardTransaction): TxnItem[] {
  if (t.status === "declined") return [];
  const m: TxnItem[] = [];
  if (t.receiptRequired && !t.receipt) m.push("receipt");
  if (t.memoRequired && !t.memo) m.push("memo");
  if (!t.glAccount) m.push("gl");
  return m;
}

export type TxnDisplayStatus = "pending" | "cleared" | "declined" | "missing-items";

export function txnDisplayStatus(t: CardTransaction): TxnDisplayStatus {
  if (t.status === "declined") return "declined";
  if (txnMissing(t).length) return "missing-items";
  return t.status;
}

export const TXN_STATUS_LABEL: Record<TxnDisplayStatus, string> = { pending: "Pending", cleared: "Cleared", declined: "Declined", "missing-items": "Missing items" };

/** Spend this statement cycle on a card (cleared + pending). */
export function cardCycleSpend(card: AtmosCard, txns: CardTransaction[], periodStart: string): number {
  return sum(txns.filter((t) => t.cardId === card.id && t.status !== "declined" && t.date >= periodStart).map((t) => t.amount));
}

export function cardCycleCashBack(card: AtmosCard, txns: CardTransaction[], periodStart: string): number {
  return sum(txns.filter((t) => t.cardId === card.id && t.status !== "declined" && t.date >= periodStart).map((t) => t.cashBack));
}

export const CARD_TYPE_LABEL: Record<AtmosCard["type"], string> = { physical: "Physical", "virtual-recurring": "Virtual · recurring", "virtual-single-use": "Virtual · single-use" };
export const FREQUENCY_LABEL: Record<NonNullable<AtmosCard["frequency"]>, string> = { monthly: "Monthly", annual: "Annual", "usage-based": "Usage-based", "one-time": "One-time" };
export const ALLOCATION_RULE_LABEL: Record<string, string> = { rooms: "rooms", "occupied-room-nights": "occupied room nights", equal: "equal shares", custom: "custom splits" };

export function isVirtual(c: Pick<AtmosCard, "type">): boolean {
  return c.type !== "physical";
}

/** Card type filter used on Transactions and Analytics: "", "physical" or "virtual". */
export function matchesCardKind(kind: string, card: Pick<AtmosCard, "type"> | undefined): boolean {
  if (!kind) return true;
  if (!card) return false;
  return kind === "virtual" ? isVirtual(card) : card.type === "physical";
}

/** Where a card's spend lands: a property, "Portfolio · split by rooms" or "Group". */
export function cardOwnerLabel(c: Pick<AtmosCard, "propertyCode" | "allocation">, propertyName: (code: string) => string): string {
  if (c.propertyCode !== "GROUP") return propertyName(c.propertyCode);
  return c.allocation ? `Portfolio · split by ${ALLOCATION_RULE_LABEL[c.allocation.rule]}` : "Group";
}

/** Where a charge lands: "Portfolio · 12 properties" for allocated charges. */
export function txnOwnerLabel(t: Pick<CardTransaction, "propertyCode" | "allocationSplits">, propertyName: (code: string) => string): string {
  if (t.propertyCode !== "GROUP") return propertyName(t.propertyCode);
  return t.allocationSplits ? `Portfolio · ${t.allocationSplits.length} properties` : "Group";
}

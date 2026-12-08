import { SUPPLIES_FNB_CASH_BACK_RATE } from "@/lib/config/rewards";
import { fromCents, toCents } from "@/lib/logic/money";
import type { CardTransaction, Department } from "@/lib/types";
import type { TierRequest } from "@/lib/seed/tier-requests";

// Cash back by tier. The UI shows totals and tiers, never a rate.

export type Tier = "hotel-ops" | "everything-else";
export const TIER_LABEL: Record<Tier, string> = { "hotel-ops": "Hotel operations", "everything-else": "Everything else" };

export function requestFor(t: Pick<CardTransaction, "id">, requests: TierRequest[]): TierRequest | undefined {
  return requests.find((r) => r.txnId === t.id);
}

/** The tier a charge earns at, counting an approved review. */
export function tierOf(t: Pick<CardTransaction, "id" | "cashBackRate">, requests: TierRequest[] = []): Tier {
  if (t.cashBackRate >= SUPPLIES_FNB_CASH_BACK_RATE) return "hotel-ops";
  return requestFor(t, requests)?.status === "approved" ? "hotel-ops" : "everything-else";
}

/** Cash back on a charge, including what an approved review added. */
export function cashBackOf(t: Pick<CardTransaction, "id" | "cashBack">, requests: TierRequest[] = []): number {
  const r = requestFor(t, requests);
  return r?.status === "approved" && r.added ? fromCents(toCents(t.cashBack) + toCents(r.added)) : t.cashBack;
}

/** What approval adds: the difference between the two tiers on this charge. */
export function tierUplift(t: Pick<CardTransaction, "amount" | "cashBack">): number {
  return fromCents(Math.round(toCents(t.amount) * SUPPLIES_FNB_CASH_BACK_RATE) - toCents(t.cashBack));
}

/** Card categories that are never hotel operations supplies, so they don't offer a review. */
export const NOT_REVIEWABLE = ["Software", "Advertising", "Gift cards", "Ground transportation", "Meals with guests"];

export type TierRequestGate = { ok: true } | { ok: false; reason: "not-eligible" | "already-requested" | "needs-receipt"; message: string };

/** Whether "Request hotel operations tier" can be sent for a charge. */
export function canRequestTier(t: Pick<CardTransaction, "id" | "cashBackRate" | "status" | "receipt" | "category">, requests: TierRequest[]): TierRequestGate {
  if (requestFor(t, requests)) return { ok: false, reason: "already-requested", message: "Already reviewed." };
  if (t.status === "declined" || tierOf(t, requests) === "hotel-ops" || NOT_REVIEWABLE.includes(t.category)) return { ok: false, reason: "not-eligible", message: "Not eligible for review." };
  if (!t.receipt) return { ok: false, reason: "needs-receipt", message: "Attach the receipt first" };
  return { ok: true };
}

/** Add a request. New requests wait with Atmos for review. */
export function addTierRequest(requests: TierRequest[], t: Pick<CardTransaction, "id" | "cashBackRate" | "status" | "receipt" | "category">, input: { category: string; note: string; requestedBy: string; at: string }): { ok: true; requests: TierRequest[]; request: TierRequest } | { ok: false; message: string } {
  const gate = canRequestTier(t, requests);
  if (!gate.ok) return { ok: false, message: gate.message };
  if (!input.category) return { ok: false, message: "Choose what the purchase was." };
  const request: TierRequest = { id: `TQ-${requests.length + 1}`, txnId: t.id, category: input.category, note: input.note.trim(), requestedBy: input.requestedBy, requestedAt: input.at, status: "review" };
  return { ok: true, requests: [...requests, request], request };
}

export function requestStatusText(r: TierRequest): string {
  if (r.status === "review") return "With ΛTMOS for review";
  if (r.status === "approved") return `Approved · $${(r.added ?? 0).toFixed(2)} added`;
  return "Stays at Everything else";
}

type Earned = Pick<CardTransaction, "id" | "cashBack" | "cashBackRate" | "status" | "department" | "propertyCode" | "cardholderId" | "cardholderName">;

/** Cash back totals by a key, largest first. */
export function cashBackBy<K extends string>(txns: Earned[], requests: TierRequest[], key: (t: Earned) => K): { key: K; amount: number }[] {
  const m = new Map<K, number>();
  for (const t of txns) {
    if (t.status === "declined") continue;
    m.set(key(t), (m.get(key(t)) ?? 0) + toCents(cashBackOf(t, requests)));
  }
  return [...m.entries()].map(([k, c]) => ({ key: k, amount: fromCents(c) })).filter((x) => x.amount > 0).sort((a, b) => b.amount - a.amount);
}

export function totalCashBack(txns: Earned[], requests: TierRequest[]): number {
  return fromCents(txns.filter((t) => t.status !== "declined").reduce((s, t) => s + toCents(cashBackOf(t, requests)), 0));
}

export const byTier = (txns: Earned[], requests: TierRequest[]) => cashBackBy(txns, requests, (t) => tierOf(t, requests));
export const byDept = (txns: Earned[], requests: TierRequest[]) => cashBackBy<Department>(txns, requests, (t) => t.department);

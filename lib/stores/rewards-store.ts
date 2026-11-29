"use client";

import { createStore } from "./create-store";
import { TIER_REQUESTS, type TierRequest } from "@/lib/seed/tier-requests";
import { addTierRequest } from "@/lib/data/rewards";
import { actionTimestamp } from "@/lib/seed/clock";
import type { CardTransaction } from "@/lib/types";

export const tierRequestsStore = createStore<TierRequest[]>(TIER_REQUESTS);
export const useTierRequests = tierRequestsStore.useStore;

/** Send a charge to Atmos for Hotel operations review. It stays "With Atmos for review". */
export function requestHotelOpsTier(txn: CardTransaction, category: string, note: string, requestedBy: string) {
  const r = addTierRequest(tierRequestsStore.getState(), txn, { category, note, requestedBy, at: actionTimestamp() });
  if (r.ok) tierRequestsStore.setState(r.requests);
  return r;
}

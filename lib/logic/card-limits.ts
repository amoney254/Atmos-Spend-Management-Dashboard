import { fromCents, toCents } from "./money";

export type CardAuthorization = { approved: true } | { approved: false; reason: string };

/**
 * Authorization against the card limits: a charge is declined when it would
 * take its property's cycle spend over the property sub-limit (shared
 * virtual-card charges count toward Group), or the company over the group limit.
 */
export function authorizeCardCharge(amount: number, owner: { name: string; used: number; limit: number }, group: { used: number; limit: number }): CardAuthorization {
  if (fromCents(toCents(owner.used) + toCents(amount)) > owner.limit) return { approved: false, reason: `Over ${owner.name} card sub-limit` };
  if (fromCents(toCents(group.used) + toCents(amount)) > group.limit) return { approved: false, reason: "Over the company card limit" };
  return { approved: true };
}

"use client";

// Card actions from the UI. Seed mode: exactly the in-memory behaviour as
// before. Supabase mode: also saved through app/actions/cards.ts (card events
// + audit entries in the database), rolled back on failure.

import type { AtmosCard } from "@/lib/types";
import { requestCardAction, setCardLimitsAction, setCardStatusAction } from "@/app/actions/cards";
import type { CardLimitsInput } from "@/lib/repositories/types";
import { cardsStore, issueCard, replaceCard, updateCard, type IssueCardInput } from "./card-store";
import { failureMessage, persist, SAVES_TO_DATABASE } from "./persist";
import { toast } from "./toast-store";

const current = (id: string) => cardsStore.getState().find((c) => c.id === id);
const restore = (card: AtmosCard | undefined) => () => card && cardsStore.setState((cs) => cs.map((c) => (c.id === card.id ? card : c)));
const keepSaved = (card: AtmosCard) => updateCard(card.id, { status: card.status, monthlyLimit: card.monthlyLimit, perChargeCap: card.perChargeCap });

export function setCardStatus(id: string, status: "active" | "frozen" | "closed", patch: Partial<AtmosCard> = {}) {
  const before = current(id);
  updateCard(id, { ...patch, status });
  persist(() => setCardStatusAction(id, status), restore(before), keepSaved);
}

export function setCardLimits(id: string, input: CardLimitsInput) {
  const before = current(id);
  updateCard(id, { ...(input.monthlyLimit !== undefined ? { monthlyLimit: input.monthlyLimit } : {}), ...(input.perChargeCap !== undefined ? { perChargeCap: input.perChargeCap } : {}) });
  persist(() => setCardLimitsAction(id, input), restore(before), keepSaved);
}

/**
 * Issue (demo) or request (database) a card. In supabase mode the card
 * doesn't exist until the issuer creates it, so nothing is added to the list;
 * returns null and toasts the outcome. In seed mode returns the new card.
 */
export function issueOrRequestCard(input: IssueCardInput): AtmosCard | null {
  if (!SAVES_TO_DATABASE) return issueCard(input);
  requestCardAction(input)
    .then((res) => toast(res.ok ? `Card requested for ${input.cardholderName}. It shows here once the issuer creates it.` : `Not requested. ${failureMessage(res)}`))
    .catch(() => toast("Not requested. Couldn't save. Try again."));
  return null;
}

/** Close a card and issue (demo) or request (database) its replacement. */
export function replaceOrRequestCard(id: string): AtmosCard | null {
  if (!SAVES_TO_DATABASE) return replaceCard(id);
  const old = current(id);
  if (!old) return null;
  setCardStatus(id, "closed");
  issueOrRequestCard({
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
  });
  return null;
}

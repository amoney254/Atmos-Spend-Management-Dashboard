"use server";

import { DATA_SOURCE } from "@/lib/env";
import { getRepositories } from "@/lib/server/repositories";
import type { ActionResult, CardLimitsInput, CardRequestInput } from "@/lib/repositories/types";
import type { AtmosCard } from "@/lib/types";
import { invalid, isCardType, isId, isMoney, isPropertyCode, isText } from "@/lib/server/action-input";

const SEED_ONLY = "Card changes are only saved when NEXT_PUBLIC_DATA_SOURCE=supabase.";

async function run<T>(name: string, fn: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    return await fn();
  } catch (e) {
    console.error(name, e);
    return { ok: false, code: "error", message: "Couldn't save. Try again." };
  }
}

/** Freeze, unfreeze or close a card. The database checks role, ownership and MFA and writes a card event + audit entry. */
export async function setCardStatusAction(cardId: string, status: "active" | "frozen" | "closed"): Promise<ActionResult<AtmosCard>> {
  if (DATA_SOURCE !== "supabase") return invalid(SEED_ONLY);
  if (!isId(cardId)) return invalid("invalid card");
  if (status !== "active" && status !== "frozen" && status !== "closed") return invalid("invalid status");
  const repos = await getRepositories();
  return run("setCardStatusAction", () => repos.cards.setStatus(cardId, status));
}

export async function setCardLimitsAction(cardId: string, input: CardLimitsInput): Promise<ActionResult<AtmosCard>> {
  if (DATA_SOURCE !== "supabase") return invalid(SEED_ONLY);
  if (!isId(cardId) || !input) return invalid("invalid card");
  const monthlyLimit = input.monthlyLimit;
  const perChargeCap = input.perChargeCap;
  if (monthlyLimit === undefined && perChargeCap === undefined) return invalid("nothing to change");
  if ((monthlyLimit !== undefined && (!isMoney(monthlyLimit) || monthlyLimit <= 0)) || (perChargeCap !== undefined && (!isMoney(perChargeCap) || perChargeCap <= 0))) return invalid("limits must be more than zero");
  const repos = await getRepositories();
  return run("setCardLimitsAction", () => repos.cards.setLimits(cardId, { monthlyLimit, perChargeCap }));
}

/** Ask for a new card. Saved as a request; the issuer integration creates the card. */
export async function requestCardAction(input: CardRequestInput): Promise<ActionResult<{ requestId: string }>> {
  if (DATA_SOURCE !== "supabase") return invalid(SEED_ONLY);
  if (!input || !isId(input.cardholderId) || !isCardType(input.type)) return invalid("invalid card request");
  if (input.propertyCode !== "GROUP" && !isPropertyCode(input.propertyCode)) return invalid("invalid property");
  if (!isMoney(input.monthlyLimit) || input.monthlyLimit <= 0) return invalid("enter a monthly limit");
  if (input.perChargeCap !== undefined && (!isMoney(input.perChargeCap) || input.perChargeCap <= 0)) return invalid("invalid per-charge cap");
  if (!isText(input.nickname, 200) || !Array.isArray(input.allowedCategories) || input.allowedCategories.length > 50 || !input.allowedCategories.every((c) => isText(c, 100))) return invalid("invalid card request");
  if (input.expiry !== undefined && !(typeof input.expiry === "string" && /^\d{2}\/\d{2}$/.test(input.expiry))) return invalid("invalid expiry");
  if (input.glAccount !== undefined && !isText(input.glAccount, 20)) return invalid("invalid GL account");
  if (input.merchantLock !== undefined && !(isText(input.merchantLock?.merchantName, 200) && typeof input.merchantLock.mcc === "string" && /^\d{4}$/.test(input.merchantLock.mcc))) return invalid("invalid merchant lock");
  const clean: CardRequestInput = {
    cardholderId: input.cardholderId,
    type: input.type,
    monthlyLimit: input.monthlyLimit,
    allowedCategories: input.allowedCategories,
    propertyCode: input.propertyCode,
    nickname: input.nickname,
    ...(input.perChargeCap !== undefined ? { perChargeCap: input.perChargeCap } : {}),
    ...(input.expiry !== undefined ? { expiry: input.expiry } : {}),
    ...(input.glAccount !== undefined ? { glAccount: input.glAccount } : {}),
    ...(input.merchantLock ? { merchantLock: { merchantName: input.merchantLock.merchantName, mcc: input.merchantLock.mcc } } : {}),
    ...(input.frequency && ["monthly", "annual", "usage-based", "one-time"].includes(input.frequency) ? { frequency: input.frequency } : {}),
    ...(input.allocation && ["occupied-room-nights", "rooms", "headcount", "equal"].includes(input.allocation.rule) ? { allocation: { rule: input.allocation.rule } } : {}),
  };
  const repos = await getRepositories();
  return run("requestCardAction", () => repos.cards.requestCard(clean));
}

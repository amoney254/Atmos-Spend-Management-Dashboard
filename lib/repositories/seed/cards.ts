import type { AtmosCard, CardStatement, CardTransaction, User } from "@/lib/types";
import type { CashbackEntry } from "@/lib/db/card-mappers";
import type { CardRepository } from "../types";
import { CARD_MANAGER_ROLES, fail, needsMfa, ok, seesProperty } from "./rules";

export type SeedCardData = { cards: AtmosCard[]; transactions: CardTransaction[]; statements: CardStatement[] };

/** In-memory card repository (arrays are owned by the caller and mutated in place). */
export function createSeedCards(data: SeedCardData, actor: () => User | undefined, mfaVerified: boolean): CardRepository & { requests: unknown[] } {
  const requests: { id: string; input: unknown; requestedBy: string }[] = [];

  const visible = (me: User, c: AtmosCard) => seesProperty(me, c.propertyCode) || c.cardholderId === me.id || (c.propertyCode === "GROUP" && !!c.allocation);

  function find(cardId: string) {
    const me = actor();
    const card = data.cards.find((c) => c.id === cardId);
    if (!me || !card || !visible(me, card)) return null;
    return { me, card };
  }

  return {
    requests,
    async listCards() {
      const me = actor();
      return me ? structuredClone(data.cards.filter((c) => visible(me, c))) : [];
    },
    async listTransactions() {
      const me = actor();
      if (!me) return [];
      const own = new Set(data.cards.filter((c) => c.cardholderId === me.id).map((c) => c.id));
      return structuredClone(data.transactions.filter((t) => own.has(t.cardId) || seesProperty(me, t.propertyCode) || (me.scope !== "all" && (t.allocationSplits ?? []).some((s) => seesProperty(me, s.propertyCode)))));
    },
    async listStatements() {
      const me = actor();
      return me?.scope === "all" ? structuredClone(data.statements) : [];
    },
    async listCashback(): Promise<CashbackEntry[]> {
      const me = actor();
      if (me?.scope !== "all") return [];
      return data.statements.filter((s) => s.cashBack).map((s) => ({ id: `cb-${s.id}`, kind: "earned", amount: s.cashBack, date: s.periodEnd, statementId: s.id, rate: null, note: null }));
    },

    async setStatus(cardId, status) {
      const f = find(cardId);
      if (!f) return fail("not_found", "card not found");
      const { me, card } = f;
      if (card.status === "closed" || card.status === "locked") return fail("invalid", `card is ${card.status} and can't change`);
      if (card.status === status) return ok(structuredClone(card));
      if (!CARD_MANAGER_ROLES.has(me.role) && !(card.cardholderId === me.id && status === "frozen")) return fail("forbidden", "your role can't change this card");
      if (status !== "frozen" && needsMfa(me, mfaVerified)) return fail("mfa_required", "mfa_required");
      card.status = status;
      if (status === "closed" && card.expectedNextCharge !== undefined) card.expectedNextCharge = null;
      return ok(structuredClone(card));
    },

    async setLimits(cardId, input) {
      const f = find(cardId);
      if (!f) return fail("not_found", "card not found");
      const { me, card } = f;
      if (!CARD_MANAGER_ROLES.has(me.role)) return fail("forbidden", "your role can't change card limits");
      if (needsMfa(me, mfaVerified)) return fail("mfa_required", "mfa_required");
      if (card.status === "closed" || card.status === "locked") return fail("invalid", `card is ${card.status} and can't change`);
      if ((input.monthlyLimit !== undefined && !(input.monthlyLimit > 0)) || (input.perChargeCap !== undefined && !(input.perChargeCap > 0))) return fail("invalid", "limits must be more than zero");
      if (input.monthlyLimit !== undefined) card.monthlyLimit = input.monthlyLimit;
      if (input.perChargeCap !== undefined) card.perChargeCap = input.perChargeCap;
      return ok(structuredClone(card));
    },

    async requestCard(input) {
      const me = actor();
      if (!me) return fail("forbidden", "not a member");
      if (!seesProperty(me, input.propertyCode)) return fail("forbidden", "you can't request cards for that property");
      if (!CARD_MANAGER_ROLES.has(me.role) && input.cardholderId !== me.id) return fail("forbidden", "you can only request a card for yourself");
      if (!(input.monthlyLimit > 0)) return fail("invalid", "enter a monthly limit");
      const id = `CR-${requests.length + 1}`;
      requests.push({ id, input: structuredClone(input), requestedBy: me.id });
      return ok({ requestId: id });
    },
  };
}

import type { AtmosCard } from "@/lib/types";
import type { CardRow, CardTransactionRow, CashbackRow, Json, PaymentEventRow, StatementRow } from "@/lib/db/types";
import { cardFromRow, cardTypeToDb, cashbackFromRow, latestStatements, latestTransactions, statementFromRow, txnFromRow, type CardSummary } from "@/lib/db/card-mappers";
import { dollarsToCents, nullableDollarsToCents } from "@/lib/db/cents";
import { TODAY } from "@/lib/seed/now";
import type { ActionResult, CardRepository } from "../types";
import { chunk, fetchAll, rowIdFor, rpcFailure, type Lookups, type SpendSupabaseClient } from "./shared";

/** Card area through PostgREST as the signed-in user (RLS decides what's visible). */
export function createSupabaseCards(supabase: SpendSupabaseClient, companyId: string, lookups: () => Promise<Lookups>): CardRepository {
  const cardRows = () => fetchAll<CardRow>((f, t) => supabase.from("cards").select("*").eq("company_id", companyId).order("seed_key").order("id").range(f, t));

  async function toCard(row: CardRow): Promise<AtmosCard> {
    return cardFromRow(row, await lookups());
  }

  async function freshCard(id: string): Promise<ActionResult<AtmosCard>> {
    const { data, error } = await supabase.from("cards").select("*").eq("id", id).single();
    if (error) return rpcFailure(error);
    return { ok: true, value: await toCard(data) };
  }

  return {
    async listCards() {
      const [rows, ui] = await Promise.all([cardRows(), lookups()]);
      return rows.map((r) => cardFromRow(r, ui));
    },

    async listTransactions() {
      const [cards, rows, ui] = await Promise.all([
        cardRows(),
        fetchAll<CardTransactionRow>((f, t) => supabase.from("card_transactions").select("*").eq("company_id", companyId).order("occurred_at", { ascending: false }).order("id").range(f, t)),
        lookups(),
      ]);
      const byId = new Map<string, CardSummary>(cards.map((r) => [r.id, cardFromRow(r, ui)]));
      // A charge can be visible when its card isn't (rare: a property-scoped
      // member sees an allocated charge on a card they can't see).
      const unknown = (id: string): CardSummary => ({ id, last4: "", cardholderId: "", cardholderName: "" });
      return latestTransactions(rows).map((r) => txnFromRow(r, byId.get(r.card_id) ?? unknown(r.card_id), ui));
    },

    async listStatements() {
      const [rows, payments] = await Promise.all([
        fetchAll<StatementRow>((f, t) => supabase.from("statements").select("*").eq("company_id", companyId).order("period_end").order("id").range(f, t)),
        fetchAll<{ id: string; statement_id: string | null }>((f, t) => supabase.from("payments").select("id, statement_id").eq("company_id", companyId).eq("kind", "card_statement").order("id").range(f, t)),
      ]);
      const events = (
        await Promise.all(
          chunk(payments.map((p) => p.id), 150).map((c) =>
            fetchAll<Pick<PaymentEventRow, "payment_id" | "occurred_at">>((f, t) => supabase.from("payment_events").select("payment_id, occurred_at").in("payment_id", c).eq("status", "settled").order("occurred_at").range(f, t))
          )
        )
      ).flat();
      const settledByPayment = new Map(events.map((e) => [e.payment_id, e.occurred_at]));
      const settledByStatement = new Map<string, string>();
      for (const p of payments) {
        const at = settledByPayment.get(p.id);
        if (p.statement_id && at) settledByStatement.set(p.statement_id, at);
      }
      return latestStatements(rows).map((r) => statementFromRow(r, settledByStatement.get(r.id) ?? null, TODAY));
    },

    async listCashback() {
      const [rows, statements] = await Promise.all([
        fetchAll<CashbackRow>((f, t) => supabase.from("cashback").select("*").eq("company_id", companyId).order("entry_date").order("id").range(f, t)),
        fetchAll<{ id: string; seed_key: string | null }>((f, t) => supabase.from("statements").select("id, seed_key").eq("company_id", companyId).order("id").range(f, t)),
      ]);
      const key = new Map(statements.map((s) => [s.id, s.seed_key ?? s.id]));
      return rows.map((r) => cashbackFromRow(r, (id) => key.get(id) ?? id));
    },

    async setStatus(cardId, status, reason) {
      const id = await rowIdFor(supabase, "cards", companyId, cardId);
      if (!id) return { ok: false, code: "not_found", message: "card not found" };
      const { error } = await supabase.rpc("set_card_status", { p_card: id, p_status: status, p_reason: reason ?? null });
      return error ? rpcFailure(error) : freshCard(id);
    },

    async setLimits(cardId, input) {
      const id = await rowIdFor(supabase, "cards", companyId, cardId);
      if (!id) return { ok: false, code: "not_found", message: "card not found" };
      const { error } = await supabase.rpc("set_card_limit", {
        p_card: id,
        p_monthly_limit_cents: input.monthlyLimit === undefined ? null : dollarsToCents(input.monthlyLimit),
        p_per_charge_cap_cents: input.perChargeCap === undefined ? null : dollarsToCents(input.perChargeCap),
      });
      return error ? rpcFailure(error) : freshCard(id);
    },

    async requestCard(input) {
      const holder = (await lookups()).memberRowId(input.cardholderId);
      if (!holder) return { ok: false, code: "not_found", message: "cardholder not found" };
      const details: Record<string, unknown> = {};
      if (input.merchantLock) details.merchantLock = input.merchantLock;
      if (input.frequency) details.frequency = input.frequency;
      if (input.allocation) details.allocation = input.allocation;
      const { data, error } = await supabase.rpc("request_card", {
        p_company: companyId,
        p_cardholder: holder,
        p_type: cardTypeToDb(input.type),
        p_property_code: input.propertyCode === "GROUP" ? null : input.propertyCode,
        p_nickname: input.nickname,
        p_monthly_limit_cents: dollarsToCents(input.monthlyLimit),
        p_per_charge_cap_cents: nullableDollarsToCents(input.perChargeCap ?? null),
        p_allowed_categories: input.allowedCategories,
        p_default_gl_account_code: input.glAccount ?? null,
        p_expiry: input.expiry ?? null,
        p_details: details as Json,
      });
      return error ? rpcFailure(error) : { ok: true, value: { requestId: data as string } };
    },
  };
}

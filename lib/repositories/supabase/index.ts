// Supabase-backed repositories. Every query runs as the signed-in user, so
// RLS decides what comes back (a Midtown GM gets Midtown's invoices only).
// Rows are converted to the UI's types by lib/db/mappers.

import type { Bill } from "@/lib/types";
import type { ApprovalRow, InvoiceLineItemRow, InvoiceRow, MemberRow } from "@/lib/db/types";
import { memberToUser, propertyFromDb, rowsToBill } from "@/lib/db/mappers";
import type { DecisionInput, DecisionResult, Repositories } from "../types";
import { chunk, createLookups, decisionErrorCode, fetchAll, groupBy, UUID, type SpendSupabaseClient } from "./shared";
import { createSupabaseMemberAdmin } from "./members";
import { createSupabaseCards } from "./cards";
import { createSupabaseExpenses } from "./expenses";

export { fetchAll, decisionErrorCode, type SpendSupabaseClient } from "./shared";

export function createSupabaseRepositories(supabase: SpendSupabaseClient, companyId: string): Repositories {
  const lookups = createLookups(supabase, companyId);

  async function toBills(rows: InvoiceRow[]): Promise<Bill[]> {
    if (!rows.length) return [];
    const ids = rows.map((r) => r.id);
    const [ui, lineItems, approvals] = await Promise.all([
      lookups(),
      // .in() puts ids in the URL, so fetch children in batches.
      Promise.all(chunk(ids, 150).map((c) => fetchAll<InvoiceLineItemRow>((f, t) => supabase.from("invoice_line_items").select("*").in("invoice_id", c).order("id").range(f, t)))).then((x) => x.flat()),
      Promise.all(chunk(ids, 150).map((c) => fetchAll<ApprovalRow>((f, t) => supabase.from("approvals").select("*").in("invoice_id", c).order("id").range(f, t)))).then((x) => x.flat()),
    ]);
    const liBy = groupBy(lineItems, (l) => l.invoice_id);
    const apBy = groupBy(approvals, (a) => a.invoice_id);
    return rows.map((r) => rowsToBill(r, liBy.get(r.id) ?? [], apBy.get(r.id) ?? [], ui));
  }

  async function invoiceRow(uiId: string): Promise<InvoiceRow | null> {
    const q = supabase.from("invoices").select("*").eq("company_id", companyId);
    const { data, error } = await (UUID.test(uiId) ? q.eq("id", uiId) : q.eq("seed_key", uiId)).maybeSingle();
    if (error) throw new Error(error.message);
    return data;
  }

  return {
    source: "supabase",
    companyId,
    members: createSupabaseMemberAdmin(supabase, companyId, lookups),
    cards: createSupabaseCards(supabase, companyId, lookups),
    expenses: createSupabaseExpenses(supabase, companyId, lookups),
    org: {
      async getCompany() {
        const { data, error } = await supabase.from("companies").select("id, name").eq("id", companyId).single();
        if (error) throw new Error(error.message);
        return data;
      },
      async listProperties() {
        const [rows, ui] = await Promise.all([
          fetchAll((f, t) => supabase.from("properties").select("*").eq("company_id", companyId).order("code").range(f, t)),
          lookups(),
        ]);
        return rows.map((r) => propertyFromDb(r, r.gm_member_id ? ui.member(r.gm_member_id) : ""));
      },
      async listMembers() {
        const [members, scopes, properties] = await Promise.all([
          fetchAll<MemberRow>((f, t) => supabase.from("members").select("*").eq("company_id", companyId).eq("app_access", true).order("created_at").order("id").range(f, t)),
          fetchAll<{ member_id: string; property_id: string }>((f, t) => supabase.from("member_properties").select("member_id, property_id").eq("company_id", companyId).order("member_id").range(f, t)),
          fetchAll<{ id: string; code: string }>((f, t) => supabase.from("properties").select("id, code").eq("company_id", companyId).range(f, t)),
        ]);
        // Property codes the viewer can't see (RLS) are left out of other members' scopes.
        const code = new Map(properties.map((p) => [p.id, p.code]));
        const byMember = groupBy(scopes, (s) => s.member_id);
        return members.map((m) => memberToUser(m, (byMember.get(m.id) ?? []).map((s) => code.get(s.property_id)).filter((c): c is string => !!c)));
      },
    },
    invoices: {
      async list() {
        const rows = await fetchAll<InvoiceRow>((f, t) => supabase.from("invoices").select("*").eq("company_id", companyId).order("seed_key").order("id").range(f, t));
        return toBills(rows);
      },
      async get(id) {
        const row = await invoiceRow(id);
        return row ? (await toBills([row]))[0] : null;
      },
    },
    approvals: {
      async decide(input: DecisionInput): Promise<DecisionResult> {
        const row = await invoiceRow(input.invoiceId);
        if (!row) return { ok: false, code: "not_found", message: "invoice not found" };
        const { error } = await supabase.rpc("decide_invoice", {
          p_invoice_id: row.id,
          p_decision: input.decision,
          p_note: input.note ?? null,
          p_via: input.via ?? null,
        });
        if (error) return { ok: false, code: decisionErrorCode(error), message: error.message };
        const fresh = await invoiceRow(row.id);
        if (!fresh) return { ok: false, code: "not_found", message: "invoice not found" };
        return { ok: true, bill: (await toBills([fresh]))[0] };
      },
    },
  };
}

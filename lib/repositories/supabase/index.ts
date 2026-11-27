// Supabase-backed repositories. Every query runs as the signed-in user, so
// RLS decides what comes back (a Midtown GM gets Midtown's invoices only).
// Rows are converted to the UI's types by lib/db/mappers.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Bill, PropertyCode, Role } from "@/lib/types";
import type { ApprovalRow, Database, InvoiceLineItemRow, InvoiceRow, MemberRow } from "@/lib/db/types";
import { memberToUser, propertyFromDb, ROLE_FROM_DB, rowsToBill, type UiIdLookup } from "@/lib/db/mappers";
import type { DecisionErrorCode, DecisionInput, DecisionResult, Repositories } from "../types";

export type SpendSupabaseClient = SupabaseClient<Database, "spend">;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAGE = 1000; // PostgREST max_rows

type PageResult<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

/** Reads every row of a query in pages (PostgREST caps each response). */
export async function fetchAll<T>(page: (from: number, to: number) => PageResult<T>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) return out;
  }
}

function groupBy<T>(xs: T[], key: (x: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const x of xs) {
    const k = key(x);
    const list = m.get(k);
    if (list) list.push(x);
    else m.set(k, [x]);
  }
  return m;
}

function chunk<T>(xs: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
}

export function decisionErrorCode(error: { code?: string; message?: string }): DecisionErrorCode {
  if (error.message === "mfa_required") return "mfa_required";
  if (error.code === "P0002") return "not_found";
  if (error.code === "42501") return "forbidden";
  if (error.code === "22023" || error.code === "55000") return "invalid";
  return "error";
}

export function createSupabaseRepositories(supabase: SpendSupabaseClient, companyId: string): Repositories {
  let lookupPromise: Promise<UiIdLookup> | null = null;

  function lookups(): Promise<UiIdLookup> {
    lookupPromise ??= (async () => {
      const [members, vendors, properties] = await Promise.all([
        fetchAll<Pick<MemberRow, "id" | "seed_key" | "role">>((f, t) => supabase.from("members").select("id, seed_key, role").eq("company_id", companyId).order("id").range(f, t)),
        fetchAll<{ id: string; seed_key: string | null }>((f, t) => supabase.from("vendors").select("id, seed_key").eq("company_id", companyId).order("id").range(f, t)),
        fetchAll<{ id: string; code: string }>((f, t) => supabase.from("properties").select("id, code").eq("company_id", companyId).order("id").range(f, t)),
      ]);
      const m = new Map(members.map((x) => [x.id, x]));
      const v = new Map(vendors.map((x) => [x.id, x.seed_key ?? x.id]));
      const p = new Map(properties.map((x) => [x.id, x.code as PropertyCode]));
      return {
        member: (id) => m.get(id)?.seed_key ?? id,
        memberRole: (id): Role | undefined => (m.has(id) ? ROLE_FROM_DB[m.get(id)!.role] : undefined),
        vendor: (id) => v.get(id) ?? id,
        property: (id) => p.get(id),
      };
    })();
    return lookupPromise;
  }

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
          fetchAll<MemberRow>((f, t) => supabase.from("members").select("*").eq("company_id", companyId).order("created_at").order("id").range(f, t)),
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

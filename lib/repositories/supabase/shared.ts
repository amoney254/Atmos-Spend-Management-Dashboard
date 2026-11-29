// Helpers shared by the Supabase repositories.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { PropertyCode, Role } from "@/lib/types";
import type { Database, MemberRow } from "@/lib/db/types";
import { ROLE_FROM_DB, type UiIdLookup } from "@/lib/db/mappers";
import type { ActionErrorCode, ActionResult, DecisionErrorCode } from "../types";

export type SpendSupabaseClient = SupabaseClient<Database, "spend">;

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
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

export function groupBy<T>(xs: T[], key: (x: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const x of xs) {
    const k = key(x);
    const list = m.get(k);
    if (list) list.push(x);
    else m.set(k, [x]);
  }
  return m;
}

export function chunk<T>(xs: T[], n: number): T[][] {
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

/** Postgres / PostgREST error → the app's error codes (23505 = unique violation → conflict). */
export function actionErrorCode(error: { code?: string; message?: string }): ActionErrorCode {
  if (error.code === "23505") return "conflict";
  return decisionErrorCode(error);
}

export function rpcFailure<T>(error: { code?: string; message?: string }): ActionResult<T> {
  return { ok: false, code: actionErrorCode(error), message: error.message ?? "error" };
}

/** Row ids ⇄ UI ids for members, vendors and properties, loaded once per request. */
export type Lookups = UiIdLookup & {
  memberName(rowId: string): string;
  memberRowId(uiId: string): string | null;
  propertyRowId(code: string): string | null;
};

export function createLookups(supabase: SpendSupabaseClient, companyId: string): () => Promise<Lookups> {
  let promise: Promise<Lookups> | null = null;
  return () =>
    (promise ??= (async () => {
      const [members, vendors, properties] = await Promise.all([
        fetchAll<Pick<MemberRow, "id" | "seed_key" | "role" | "name">>((f, t) => supabase.from("members").select("id, seed_key, role, name").eq("company_id", companyId).order("id").range(f, t)),
        fetchAll<{ id: string; seed_key: string | null }>((f, t) => supabase.from("vendors").select("id, seed_key").eq("company_id", companyId).order("id").range(f, t)),
        fetchAll<{ id: string; code: string }>((f, t) => supabase.from("properties").select("id, code").eq("company_id", companyId).order("id").range(f, t)),
      ]);
      const m = new Map(members.map((x) => [x.id, x]));
      const mBySeed = new Map(members.filter((x) => x.seed_key).map((x) => [x.seed_key!, x.id]));
      const v = new Map(vendors.map((x) => [x.id, x.seed_key ?? x.id]));
      const p = new Map(properties.map((x) => [x.id, x.code as PropertyCode]));
      const pByCode = new Map(properties.map((x) => [x.code, x.id]));
      return {
        member: (id) => m.get(id)?.seed_key ?? id,
        memberName: (id) => m.get(id)?.name ?? "",
        memberRole: (id): Role | undefined => (m.has(id) ? ROLE_FROM_DB[m.get(id)!.role] : undefined),
        memberRowId: (uiId) => mBySeed.get(uiId) ?? (m.has(uiId) ? uiId : null),
        vendor: (id) => v.get(id) ?? id,
        property: (id) => p.get(id),
        propertyRowId: (code) => pByCode.get(code) ?? null,
      };
    })());
}

/** Seed key ("C-01") or row id → row id, for tables with seed_key. */
export async function rowIdFor(supabase: SpendSupabaseClient, table: "cards" | "expenses" | "card_transactions" | "receipts", companyId: string, uiId: string): Promise<string | null> {
  if (!uiId || uiId.length > 64) return null;
  const q = supabase.from(table).select("id").eq("company_id", companyId);
  const { data, error } = await (UUID.test(uiId) ? q.eq("id", uiId) : q.eq("seed_key", uiId)).maybeSingle();
  if (error) throw new Error(error.message);
  return (data as { id: string } | null)?.id ?? null;
}

/** Row id → seed key (or the id) for a set of rows, fetched in URL-sized batches. */
export async function seedKeysFor(supabase: SpendSupabaseClient, table: "card_transactions" | "expenses", ids: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids)];
  const rows = (
    await Promise.all(chunk(unique, 150).map((c) => fetchAll<{ id: string; seed_key: string | null }>((f, t) => supabase.from(table).select("id, seed_key").in("id", c).order("id").range(f, t))))
  ).flat();
  return new Map(rows.map((r) => [r.id, r.seed_key ?? r.id]));
}

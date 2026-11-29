import type { User } from "@/lib/types";
import { ROLE_TO_DB } from "@/lib/db/mappers";
import { nullableDollarsToCents } from "@/lib/db/cents";
import type { MemberAdminRepository } from "../types";
import { rpcFailure, type Lookups, type SpendSupabaseClient } from "./shared";

/** Member admin through spend.invite_member / update_member_access / set_member_status (each writes an audit entry). */
export function createSupabaseMemberAdmin(supabase: SpendSupabaseClient, companyId: string, lookups: () => Promise<Lookups>): MemberAdminRepository {
  return {
    async invite(input) {
      const email = input.email.trim().toLowerCase();
      const { data, error } = await supabase.rpc("invite_member", {
        p_company: companyId,
        p_email: email,
        p_name: input.name.trim(),
        p_role: ROLE_TO_DB[input.role],
        p_title: input.title.trim(),
        p_all_properties: input.scope === "all",
        p_property_codes: input.scope === "all" ? [] : input.scope,
        p_approval_limit_cents: nullableDollarsToCents(input.approvalLimit),
      });
      if (error) return rpcFailure(error);
      const id = data as string;
      const user: User = { id, name: input.name.trim(), email, role: input.role, title: input.title.trim() || input.role, scope: input.scope, approvalLimit: input.approvalLimit, lastActiveAt: new Date().toISOString(), status: "invited" };
      return { ok: true, value: { memberId: id, user } };
    },

    async updateAccess(memberId, input) {
      const rowId = (await lookups()).memberRowId(memberId);
      if (!rowId) return { ok: false, code: "not_found", message: "member not found" };
      const { error } = await supabase.rpc("update_member_access", {
        p_member: rowId,
        p_role: ROLE_TO_DB[input.role],
        p_title: input.title.trim(),
        p_all_properties: input.scope === "all",
        p_property_codes: input.scope === "all" ? [] : input.scope,
        p_approval_limit_cents: nullableDollarsToCents(input.approvalLimit),
      });
      return error ? rpcFailure(error) : { ok: true, value: null };
    },

    async setStatus(memberId, status) {
      const rowId = (await lookups()).memberRowId(memberId);
      if (!rowId) return { ok: false, code: "not_found", message: "member not found" };
      const { data, error } = await supabase.rpc("set_member_status", { p_member: rowId, p_status: status });
      return error ? rpcFailure(error) : { ok: true, value: { status: data as User["status"] } };
    },
  };
}

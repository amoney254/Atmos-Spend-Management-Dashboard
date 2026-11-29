"use server";

import { DATA_SOURCE } from "@/lib/env";
import { getRepositories } from "@/lib/server/repositories";
import { sendInviteEmail, type InviteEmailResult } from "@/lib/server/invite-email";
import { requestOrigin } from "@/lib/server/origin";
import { AUTH_CALLBACK_PATH, DEFAULT_AFTER_LOGIN } from "@/lib/auth/policy";
import type { AccessInput, ActionResult, InviteInput } from "@/lib/repositories/types";
import type { User } from "@/lib/types";
import { EMAIL, invalid, isId, isMoney, isRole, isScope, isText } from "@/lib/server/action-input";

const SEED_ONLY = "Members are only saved when NEXT_PUBLIC_DATA_SOURCE=supabase.";

function checkAccess(input: AccessInput): string | null {
  if (!input || !isRole(input.role)) return "invalid role";
  if (!isText(input.title, 120)) return "invalid title";
  if (!isScope(input.scope)) return "choose all properties or at least one property";
  if (input.approvalLimit !== null && !isMoney(input.approvalLimit)) return "invalid approval limit";
  return null;
}

export type InviteMemberResult = ActionResult<{ user: User; email: InviteEmailResult }>;

/**
 * Invite a member (admins only; the database checks). Writes a pending member
 * row and an audit entry, then emails an invite through Supabase Auth when a
 * server-side secret key is configured. Without one the row still exists and
 * the result says the email wasn't sent.
 */
export async function inviteMemberAction(input: InviteInput): Promise<InviteMemberResult> {
  if (DATA_SOURCE !== "supabase") return invalid(SEED_ONLY);
  const problem = checkAccess(input);
  if (problem) return invalid(problem);
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  if (!EMAIL.test(email) || email.length > 254) return invalid("enter a valid email address");
  if (!isText(input.name, 200) || !input.name.trim()) return invalid("enter a name");

  const repos = await getRepositories();
  try {
    const res = await repos.members.invite({ ...input, email, name: input.name.trim() });
    if (!res.ok) return res;
    const redirectTo = `${await requestOrigin()}${AUTH_CALLBACK_PATH}?next=${encodeURIComponent(DEFAULT_AFTER_LOGIN)}`;
    const sent = await sendInviteEmail(email, redirectTo);
    if (!sent.sent && sent.reason === "error") console.error("inviteMemberAction: invite email failed", sent.message);
    return { ok: true, value: { user: res.value.user, email: sent } };
  } catch (e) {
    console.error("inviteMemberAction", e);
    return { ok: false, code: "error", message: "Couldn't save the invite. Try again." };
  }
}

export async function updateMemberAccessAction(memberId: string, input: AccessInput): Promise<ActionResult> {
  if (DATA_SOURCE !== "supabase") return invalid(SEED_ONLY);
  if (!isId(memberId)) return invalid("invalid member");
  const problem = checkAccess(input);
  if (problem) return invalid(problem);
  const repos = await getRepositories();
  try {
    return await repos.members.updateAccess(memberId, input);
  } catch (e) {
    console.error("updateMemberAccessAction", e);
    return { ok: false, code: "error", message: "Couldn't save. Try again." };
  }
}

export async function setMemberStatusAction(memberId: string, status: "active" | "deactivated"): Promise<ActionResult<{ status: User["status"] }>> {
  if (DATA_SOURCE !== "supabase") return invalid(SEED_ONLY);
  if (!isId(memberId)) return invalid("invalid member");
  if (status !== "active" && status !== "deactivated") return invalid("invalid status");
  const repos = await getRepositories();
  try {
    return await repos.members.setStatus(memberId, status);
  } catch (e) {
    console.error("setMemberStatusAction", e);
    return { ok: false, code: "error", message: "Couldn't save. Try again." };
  }
}

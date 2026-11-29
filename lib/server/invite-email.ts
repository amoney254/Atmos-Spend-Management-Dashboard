import "server-only";
import { createSupabaseServiceClient } from "@/lib/supabase/server";

export type InviteEmailResult = { sent: true } | { sent: false; reason: "no_service_key" | "already_registered" | "error"; message?: string };

/** The one admin call this needs; lets tests pass a fake. */
export type AuthAdmin = {
  inviteUserByEmail(email: string, options: { redirectTo: string }): Promise<{ error: { message: string; status?: number; code?: string } | null }>;
};

/**
 * Sends the invite email through Supabase Auth's admin API. Runs only on the
 * server with the secret key (SUPABASE_SECRET_KEY, never NEXT_PUBLIC_). With no
 * key it sends nothing and says so; the pending member row still exists, so
 * the person can be told to sign in with Google or an email link.
 */
export async function sendInviteEmail(email: string, redirectTo: string, admin?: AuthAdmin | null): Promise<InviteEmailResult> {
  let api = admin;
  if (api === undefined) {
    if (!process.env.SUPABASE_SECRET_KEY) return { sent: false, reason: "no_service_key" };
    api = (await createSupabaseServiceClient()).auth.admin;
  }
  if (!api) return { sent: false, reason: "no_service_key" };
  try {
    const { error } = await api.inviteUserByEmail(email, { redirectTo });
    if (!error) return { sent: true };
    // An existing account just signs in; claim_invites() links it.
    if (error.status === 422 || error.code === "email_exists" || /already (been )?registered/i.test(error.message)) return { sent: false, reason: "already_registered" };
    return { sent: false, reason: "error", message: error.message };
  } catch (e) {
    return { sent: false, reason: "error", message: e instanceof Error ? e.message : String(e) };
  }
}

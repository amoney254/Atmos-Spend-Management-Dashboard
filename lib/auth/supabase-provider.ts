import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/db/types";
import type { AuthProvider, AuthResult } from "./provider";
import type { AssuranceLevel } from "./policy";
import { membershipFromRow } from "./membership";

type Client = SupabaseClient<Database, "spend">;

function fail(error: { code?: string; message?: string; status?: number } | null | undefined): AuthResult {
  if (!error) return { ok: true };
  if (error.status === 429) return { ok: false, code: "rate_limited" };
  return { ok: false, code: error.code || error.message || "unknown" };
}

/** Supabase Auth adapter for AuthProvider. */
export function createSupabaseAuthProvider(supabase: Client): AuthProvider {
  return {
    async getUser() {
      // getUser() asks the Auth server, so the result can be trusted on the server.
      const { data, error } = await supabase.auth.getUser();
      if (error || !data.user) return null;
      const meta = data.user.user_metadata ?? {};
      return { id: data.user.id, email: data.user.email ?? null, name: (meta.full_name as string | undefined) ?? (meta.name as string | undefined) ?? null };
    },

    async getAssurance() {
      const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      return { current: (data?.currentLevel ?? null) as AssuranceLevel | null, next: (data?.nextLevel ?? null) as AssuranceLevel | null };
    },

    async signInWithPassword(email, password) {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      return fail(error);
    },

    async sendSignInLink(email, redirectTo) {
      // Invite-only: never create accounts from the login form.
      const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo, shouldCreateUser: false } });
      return fail(error);
    },

    async oauthUrl(provider, redirectTo) {
      const { data, error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo, skipBrowserRedirect: true } });
      if (error || !data.url) return { ok: false, code: error?.code || "oauth" };
      return { ok: true, url: data.url };
    },

    async exchangeCode(code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      return fail(error);
    },

    async verifyEmailToken(tokenHash, type) {
      const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
      return fail(error);
    },

    async signOut() {
      await supabase.auth.signOut();
    },

    async enrollTotp() {
      // Drop half-finished enrollments so retries don't pile up unverified factors.
      const { data: factors } = await supabase.auth.mfa.listFactors();
      for (const f of factors?.all ?? []) {
        if (f.factor_type === "totp" && f.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: f.id });
      }
      const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: `Atmos ${new Date().toISOString().slice(0, 10)}` });
      if (error || !data) return { ok: false, code: error?.code || "enroll_failed" };
      return { ok: true, enrollment: { factorId: data.id, qrCodeSvg: data.totp.qr_code, secret: data.totp.secret } };
    },

    async verifyTotp(code, factorId) {
      let id = factorId;
      if (!id) {
        const { data } = await supabase.auth.mfa.listFactors();
        id = data?.totp.find((f) => f.status === "verified")?.id;
      }
      if (!id) return { ok: false, code: "no_factor" };
      const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: id, code });
      return error ? { ok: false, code: error.status === 429 ? "rate_limited" : "invalid_code" } : { ok: true };
    },

    async memberships() {
      const { data, error } = await supabase.rpc("my_memberships");
      if (error || !data) return [];
      return data.map(membershipFromRow);
    },

    async claimInvites() {
      const { data } = await supabase.rpc("claim_invites");
      return typeof data === "number" ? data : 0;
    },
  };
}

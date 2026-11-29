// The one seam between Atmos and its identity provider. Everything else in
// the app (pages, actions, proxy, repositories) talks to this interface, so
// swapping Supabase Auth for another provider means writing one new adapter.

import type { AssuranceLevel } from "./policy";
import type { AuthUser, Membership } from "./types";

export type AuthResult = { ok: true } | { ok: false; code: string };

/** Email link kinds the callback accepts as ?token_hash=&type=. */
export type EmailTokenType = "invite" | "magiclink" | "email";

export type TotpEnrollment = { factorId: string; qrCodeSvg: string; secret: string };

export interface AuthProvider {
  getUser(): Promise<AuthUser | null>;
  getAssurance(): Promise<{ current: AssuranceLevel | null; next: AssuranceLevel | null }>;
  signInWithPassword(email: string, password: string): Promise<AuthResult>;
  /** Emails a one-time sign-in link that lands on `redirectTo`. */
  sendSignInLink(email: string, redirectTo: string): Promise<AuthResult>;
  /** URL to send the browser to for OAuth; it comes back to `redirectTo` with ?code=. */
  oauthUrl(provider: "google", redirectTo: string): Promise<{ ok: true; url: string } | { ok: false; code: string }>;
  /** Completes OAuth / email-link sign-in from the callback. */
  exchangeCode(code: string): Promise<AuthResult>;
  /** Completes a sign-in from an emailed token hash (admin invites, which can't use PKCE). */
  verifyEmailToken(tokenHash: string, type: EmailTokenType): Promise<AuthResult>;
  signOut(): Promise<void>;
  enrollTotp(): Promise<{ ok: true; enrollment: TotpEnrollment } | { ok: false; code: string }>;
  /** Verifies a TOTP code against `factorId`, or the user's verified factor when omitted. Raises the session to aal2. */
  verifyTotp(code: string, factorId?: string): Promise<AuthResult>;
  /** Companies the user belongs to, with role and property scope. */
  memberships(): Promise<Membership[]>;
  /** Links pending invites (matched on the verified email) to this user. */
  claimInvites(): Promise<number>;
}

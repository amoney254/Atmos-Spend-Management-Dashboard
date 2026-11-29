// Provider-agnostic auth rules. Pure functions only, so they're unit tested
// and shared by the proxy, server actions and pages.

import type { Role } from "@/lib/types";

/**
 * Roles that approve or pay must use a second factor (TOTP). Mirrors
 * spend.roles.requires_mfa (= can_approve or can_pay) in the database, which
 * is what actually enforces it in spend.decide_invoice.
 */
export const ROLES_REQUIRING_MFA: ReadonlySet<Role> = new Set<Role>(["Admin", "CFO", "Regional Controller", "AP Manager", "General Manager"]);

export function roleRequiresMfa(role: Role): boolean {
  return ROLES_REQUIRING_MFA.has(role);
}

export type AssuranceLevel = "aal1" | "aal2";

export type MfaStep = "ok" | "enroll" | "challenge";

/**
 * What the signed-in user must do before using the app:
 * - a verified factor exists but this session hasn't used it -> challenge
 *   (whatever the role: once enrolled, always asked)
 * - the role requires MFA and no factor is enrolled -> enroll
 * - otherwise -> ok
 */
export function mfaStep(input: { requiresMfa: boolean; currentLevel: AssuranceLevel | null; nextLevel: AssuranceLevel | null }): MfaStep {
  if (input.currentLevel === "aal2") return "ok";
  if (input.nextLevel === "aal2") return "challenge";
  return input.requiresMfa ? "enroll" : "ok";
}

/** ?type= values the auth callback accepts with ?token_hash= (anything else is refused). */
export function emailTokenType(raw: string | null): "invite" | "magiclink" | "email" | null {
  return raw === "invite" || raw === "magiclink" || raw === "email" ? raw : null;
}

export const LOGIN_PATH = "/login";
export const MFA_PATH = "/login/mfa";
export const AUTH_CALLBACK_PATH = "/auth/callback";
export const DEFAULT_AFTER_LOGIN = "/overview";

/** Paths reachable without a session. */
export function isPublicPath(pathname: string): boolean {
  return pathname === LOGIN_PATH || pathname.startsWith("/auth/");
}

/** Paths a signed-in user may visit before finishing MFA. */
export function isMfaPath(pathname: string): boolean {
  return pathname === MFA_PATH || pathname.startsWith("/auth/");
}

/**
 * Only same-origin relative paths are allowed as post-login destinations,
 * so ?next= can't bounce users to another site ("//evil.com", "https://…", "/\\evil").
 */
export function safeNextPath(raw: string | null | undefined, fallback = DEFAULT_AFTER_LOGIN): string {
  if (!raw) return fallback;
  let value = raw;
  try {
    value = decodeURIComponent(raw);
  } catch {
    return fallback;
  }
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\") || /[\r\n\t]/.test(value)) return fallback;
  if (value === LOGIN_PATH || value.startsWith(`${LOGIN_PATH}/`) || value.startsWith("/auth/")) return fallback;
  return value;
}

export function loginUrlFor(pathname: string, search = ""): string {
  const next = `${pathname}${search}`;
  return next && next !== "/" ? `${LOGIN_PATH}?next=${encodeURIComponent(next)}` : LOGIN_PATH;
}

/** Turns provider error messages into the plain sentences the login page shows. */
export function friendlyAuthError(code: string | null | undefined): string | null {
  switch (code) {
    case null:
    case undefined:
    case "":
      return null;
    case "invalid_email":
      return "Enter a valid email address.";
    case "invalid_credentials":
    case "Invalid login credentials":
      return "That email and password don't match.";
    case "email_not_confirmed":
      return "Confirm your email first. We sent you a link.";
    case "no_access":
      return "This account isn't a member of a company on Atmos yet. Ask your admin for an invite.";
    case "oauth":
      return "Google sign-in didn't finish. Try again.";
    case "link":
      return "That sign-in link has expired or was already used.";
    case "invalid_code":
      return "That code didn't work. Check your authenticator app and try again.";
    case "no_factor":
      return "Set up your authenticator app first.";
    case "signed_out":
      return "Your session ended. Sign in again.";
    case "rate_limited":
      return "Too many attempts. Wait a minute and try again.";
    default:
      return "Something went wrong signing in. Try again.";
  }
}

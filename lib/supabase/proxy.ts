import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import type { Database } from "@/lib/db/types";
import { AUTH_REQUIRED, supabasePublicConfig } from "@/lib/env";
import { isMfaPath, isPublicPath, loginUrlFor, mfaStep, MFA_PATH, safeNextPath, type AssuranceLevel } from "@/lib/auth/policy";

/**
 * Runs in proxy.ts on every page request: refreshes the Supabase session
 * cookie, sends signed-out users to /login, and sends users who still owe an
 * MFA step to /login/mfa. This is a UX gate only. Real enforcement is RLS
 * and the checks in each Server Function and SQL function.
 */
export async function updateSession(request: NextRequest): Promise<NextResponse> {
  if (!AUTH_REQUIRED) return NextResponse.next({ request });

  let response = NextResponse.next({ request });
  const { url, publishableKey } = supabasePublicConfig();
  const supabase = createServerClient<Database, "spend">(url, publishableKey, {
    db: { schema: "spend" },
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
        for (const [k, v] of Object.entries(headers ?? {})) response.headers.set(k, v);
      },
    },
  });

  // Don't run code between createServerClient and getClaims(): it refreshes the session.
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  const { pathname, search } = request.nextUrl;

  const redirect = (to: string) => {
    const res = NextResponse.redirect(new URL(to, request.url));
    for (const c of response.cookies.getAll()) res.cookies.set(c);
    return res;
  };

  if (!claims) {
    return isPublicPath(pathname) ? response : redirect(loginUrlFor(pathname, search));
  }
  // Signed in: /login decides for itself (it redirects onward or explains a missing membership).
  if (isPublicPath(pathname)) return response;

  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  let requiresMfa = false;
  if (aal?.currentLevel !== "aal2" && aal?.nextLevel !== "aal2") {
    const { data: memberships } = await supabase.rpc("my_memberships");
    requiresMfa = (memberships ?? []).some((m) => m.requires_mfa);
  }
  const step = mfaStep({ requiresMfa, currentLevel: (aal?.currentLevel ?? null) as AssuranceLevel | null, nextLevel: (aal?.nextLevel ?? null) as AssuranceLevel | null });

  if (step !== "ok" && !isMfaPath(pathname)) return redirect(`${MFA_PATH}?next=${encodeURIComponent(`${pathname}${search}`)}`);
  if (step === "ok" && pathname === MFA_PATH) return redirect(safeNextPath(request.nextUrl.searchParams.get("next")));
  return response;
}

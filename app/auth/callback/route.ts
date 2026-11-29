import { NextResponse, type NextRequest } from "next/server";
import { getAuthProvider } from "@/lib/auth/server";
import { emailTokenType, LOGIN_PATH, safeNextPath } from "@/lib/auth/policy";

// OAuth (Google) and email sign-in links land here with ?code=. Admin invite
// emails (Supabase can't use PKCE for those) land with ?token_hash=&type=invite
// once the invite email template points here (docs/BACKEND.md). Either way the
// session cookies are set, pending invites for that email are claimed, and we
// continue to ?next= (same-origin paths only).
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const next = safeNextPath(searchParams.get("next"));
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = emailTokenType(searchParams.get("type"));
  if (!code && !(tokenHash && type)) {
    const kind = searchParams.get("error") ? "oauth" : "link";
    return NextResponse.redirect(new URL(`${LOGIN_PATH}?error=${kind}`, request.url));
  }
  const auth = await getAuthProvider();
  const res = code ? await auth.exchangeCode(code) : await auth.verifyEmailToken(tokenHash!, type!);
  if (!res.ok) return NextResponse.redirect(new URL(`${LOGIN_PATH}?error=link`, request.url));
  await auth.claimInvites();
  return NextResponse.redirect(new URL(next, request.url));
}

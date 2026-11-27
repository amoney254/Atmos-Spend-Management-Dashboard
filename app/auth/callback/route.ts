import { NextResponse, type NextRequest } from "next/server";
import { getAuthProvider } from "@/lib/auth/server";
import { LOGIN_PATH, safeNextPath } from "@/lib/auth/policy";

// OAuth (Google) and email sign-in links land here with ?code=. Exchanging
// the code sets the session cookies; then we continue to ?next=.
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const next = safeNextPath(searchParams.get("next"));
  const code = searchParams.get("code");
  if (!code) {
    const kind = searchParams.get("error") ? "oauth" : "link";
    return NextResponse.redirect(new URL(`${LOGIN_PATH}?error=${kind}`, request.url));
  }
  const auth = await getAuthProvider();
  const res = await auth.exchangeCode(code);
  if (!res.ok) return NextResponse.redirect(new URL(`${LOGIN_PATH}?error=link`, request.url));
  await auth.claimInvites();
  return NextResponse.redirect(new URL(next, request.url));
}

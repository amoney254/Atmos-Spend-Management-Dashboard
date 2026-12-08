import { createSupabaseAuthProvider } from "@/lib/auth/supabase-provider";

type Fn = ReturnType<typeof vi.fn>;

function fakeSupabase() {
  const auth = {
    getUser: vi.fn(async () => ({ data: { user: { id: "u1", email: "a@b.co", user_metadata: { full_name: "Amanda" } } }, error: null })),
    signInWithPassword: vi.fn(async () => ({ data: {}, error: null as null | { code?: string; message?: string; status?: number } })),
    signInWithOtp: vi.fn(async () => ({ data: {}, error: null })),
    signInWithOAuth: vi.fn(async () => ({ data: { url: "https://accounts.google.com/o/oauth2/auth?x" }, error: null })),
    exchangeCodeForSession: vi.fn(async () => ({ data: {}, error: null })),
    signOut: vi.fn(async () => ({ error: null })),
    mfa: {
      getAuthenticatorAssuranceLevel: vi.fn(async () => ({ data: { currentLevel: "aal1", nextLevel: "aal2" }, error: null })),
      listFactors: vi.fn(async () => ({
        data: {
          all: [
            { id: "f-old", factor_type: "totp", status: "unverified" },
            { id: "f-ok", factor_type: "totp", status: "verified" },
          ],
          totp: [
            { id: "f-old", status: "unverified" },
            { id: "f-ok", status: "verified" },
          ],
        },
        error: null,
      })),
      unenroll: vi.fn(async () => ({ data: {}, error: null })),
      enroll: vi.fn(async () => ({ data: { id: "f-new", totp: { qr_code: "data:image/svg+xml;utf8,<svg/>", secret: "SECRET" } }, error: null })),
      challengeAndVerify: vi.fn(async () => ({ data: {}, error: null as null | { status?: number } })),
    },
  };
  const rpc = vi.fn(async (name: string) => {
    if (name === "my_memberships")
      return {
        data: [{ member_id: "m1", company_id: "c1", company_name: "Hotelify Group", seed_key: "u-amanda", name: "Amanda Yeung", email: "a@b.co", role: "regional_controller", title: "Regional Controller", all_properties: true, property_codes: [], approval_limit_cents: 25_000_000, requires_mfa: true }],
        error: null,
      };
    if (name === "claim_invites") return { data: 2, error: null };
    return { data: null, error: { message: "unknown" } };
  });
  return { auth, rpc };
}

function provider() {
  const sb = fakeSupabase();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { sb, p: createSupabaseAuthProvider(sb as any) };
}

describe("Supabase auth provider", () => {
  it("reads the user from the Auth server", async () => {
    const { p } = provider();
    expect(await p.getUser()).toEqual({ id: "u1", email: "a@b.co", name: "Amanda" });
  });

  it("returns null when there is no session", async () => {
    const { sb, p } = provider();
    (sb.auth.getUser as Fn).mockResolvedValueOnce({ data: { user: null }, error: { message: "no session" } });
    expect(await p.getUser()).toBeNull();
  });

  it("maps sign-in errors to codes", async () => {
    const { sb, p } = provider();
    expect(await p.signInWithPassword("a@b.co", "pw")).toEqual({ ok: true });
    (sb.auth.signInWithPassword as Fn).mockResolvedValueOnce({ data: {}, error: { code: "invalid_credentials", message: "Invalid login credentials", status: 400 } });
    expect(await p.signInWithPassword("a@b.co", "bad")).toEqual({ ok: false, code: "invalid_credentials" });
    (sb.auth.signInWithPassword as Fn).mockResolvedValueOnce({ data: {}, error: { message: "slow down", status: 429 } });
    expect(await p.signInWithPassword("a@b.co", "bad")).toEqual({ ok: false, code: "rate_limited" });
  });

  it("never creates accounts from an email link request", async () => {
    const { sb, p } = provider();
    await p.sendSignInLink("new@b.co", "http://localhost:3000/auth/callback?next=%2Foverview");
    expect(sb.auth.signInWithOtp).toHaveBeenCalledWith({ email: "new@b.co", options: { emailRedirectTo: "http://localhost:3000/auth/callback?next=%2Foverview", shouldCreateUser: false } });
  });

  it("builds a Google OAuth URL without redirecting server-side", async () => {
    const { sb, p } = provider();
    const res = await p.oauthUrl("google", "http://localhost:3000/auth/callback");
    expect(res).toEqual({ ok: true, url: "https://accounts.google.com/o/oauth2/auth?x" });
    expect(sb.auth.signInWithOAuth).toHaveBeenCalledWith({ provider: "google", options: { redirectTo: "http://localhost:3000/auth/callback", skipBrowserRedirect: true } });
  });

  it("clears unverified factors before enrolling a new TOTP factor", async () => {
    const { sb, p } = provider();
    const res = await p.enrollTotp();
    expect(sb.auth.mfa.unenroll).toHaveBeenCalledWith({ factorId: "f-old" });
    expect(sb.auth.mfa.unenroll).toHaveBeenCalledTimes(1);
    expect(res).toEqual({ ok: true, enrollment: { factorId: "f-new", qrCodeSvg: "data:image/svg+xml;utf8,<svg/>", secret: "SECRET" } });
  });

  it("verifies against the user's verified factor when none is given", async () => {
    const { sb, p } = provider();
    expect(await p.verifyTotp("123456")).toEqual({ ok: true });
    expect(sb.auth.mfa.challengeAndVerify).toHaveBeenCalledWith({ factorId: "f-ok", code: "123456" });
    (sb.auth.mfa.challengeAndVerify as Fn).mockResolvedValueOnce({ data: null, error: { status: 422 } });
    expect(await p.verifyTotp("000000", "f-new")).toEqual({ ok: false, code: "invalid_code" });
  });

  it("reads assurance level, memberships and claims invites", async () => {
    const { p } = provider();
    expect(await p.getAssurance()).toEqual({ current: "aal1", next: "aal2" });
    const [m] = await p.memberships();
    expect(m).toMatchObject({ uiUserId: "u-amanda", role: "Regional Controller", scope: "all", approvalLimit: 250_000, requiresMfa: true });
    expect(await p.claimInvites()).toBe(2);
  });
});

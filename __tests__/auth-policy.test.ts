import fs from "node:fs";
import path from "node:path";
import { friendlyAuthError, isMfaPath, isPublicPath, loginUrlFor, mfaStep, roleRequiresMfa, ROLES_REQUIRING_MFA, safeNextPath } from "@/lib/auth/policy";
import { membershipFromRow, primaryMembership } from "@/lib/auth/membership";
import { ROLE_FROM_DB } from "@/lib/db/mappers";
import type { MembershipRow } from "@/lib/db/types";

describe("mfaStep", () => {
  it("is ok once the session is aal2", () => {
    expect(mfaStep({ requiresMfa: true, currentLevel: "aal2", nextLevel: "aal2" })).toBe("ok");
  });
  it("challenges anyone with a verified factor on an aal1 session", () => {
    expect(mfaStep({ requiresMfa: false, currentLevel: "aal1", nextLevel: "aal2" })).toBe("challenge");
    expect(mfaStep({ requiresMfa: true, currentLevel: "aal1", nextLevel: "aal2" })).toBe("challenge");
  });
  it("asks approving/paying roles without a factor to enroll", () => {
    expect(mfaStep({ requiresMfa: true, currentLevel: "aal1", nextLevel: "aal1" })).toBe("enroll");
  });
  it("lets roles that don't approve or pay through without a factor", () => {
    expect(mfaStep({ requiresMfa: false, currentLevel: "aal1", nextLevel: "aal1" })).toBe("ok");
  });
});

describe("roles requiring MFA", () => {
  it("covers the roles that approve or pay", () => {
    expect(roleRequiresMfa("CFO")).toBe(true);
    expect(roleRequiresMfa("General Manager")).toBe(true);
    expect(roleRequiresMfa("AP Clerk")).toBe(false);
    expect(roleRequiresMfa("Viewer")).toBe(false);
  });

  it("matches the database's default role catalogue (requires_mfa = can_approve or can_pay)", () => {
    const sql = fs.readFileSync(path.join(process.cwd(), "supabase/migrations/20261127000200_spend_org.sql"), "utf8");
    const rows = [...sql.matchAll(/\(new\.id, '([a-z_]+)',\s+'[^']+',\s+(true|false),\s+(true|false),/g)];
    expect(rows).toHaveLength(8);
    const fromDb = new Set(rows.filter(([, , approve, pay]) => approve === "true" || pay === "true").map(([, role]) => ROLE_FROM_DB[role as keyof typeof ROLE_FROM_DB]));
    expect(fromDb).toEqual(new Set(ROLES_REQUIRING_MFA));
  });
});

describe("safeNextPath", () => {
  it("keeps same-origin paths", () => {
    expect(safeNextPath("/billpay/approvals?scope=NYC-MID")).toBe("/billpay/approvals?scope=NYC-MID");
    expect(safeNextPath(encodeURIComponent("/card/cards"))).toBe("/card/cards");
  });
  it.each(["https://evil.example", "//evil.example", "/\\evil.example", "javascript:alert(1)", "evil", "/login", "/login/mfa", "/auth/callback", "%E0%A4%A", "/ok\r\nSet-Cookie:x"])("rejects %s", (bad) => {
    expect(safeNextPath(bad)).toBe("/overview");
  });
  it("falls back when missing", () => {
    expect(safeNextPath(null)).toBe("/overview");
    expect(safeNextPath(undefined, "/x")).toBe("/x");
  });
});

describe("paths", () => {
  it("treats only /login and /auth/* as public", () => {
    expect(isPublicPath("/login")).toBe(true);
    expect(isPublicPath("/auth/callback")).toBe(true);
    expect(isPublicPath("/login/mfa")).toBe(false);
    expect(isPublicPath("/overview")).toBe(false);
  });
  it("allows the MFA page and auth routes before MFA is done", () => {
    expect(isMfaPath("/login/mfa")).toBe(true);
    expect(isMfaPath("/billpay")).toBe(false);
  });
  it("builds login URLs that come back to the page", () => {
    expect(loginUrlFor("/billpay/approvals", "?x=1")).toBe("/login?next=%2Fbillpay%2Fapprovals%3Fx%3D1");
    expect(loginUrlFor("/")).toBe("/login");
  });
  it("explains errors in plain words and hides unknown ones", () => {
    expect(friendlyAuthError("invalid_credentials")).toMatch(/don't match/);
    expect(friendlyAuthError("some_internal_code")).toBe("Something went wrong signing in. Try again.");
    expect(friendlyAuthError(null)).toBeNull();
  });
});

describe("membershipFromRow", () => {
  const row: MembershipRow = {
    member_id: "m1",
    company_id: "c1",
    company_name: "Hotelify Group",
    seed_key: "u-dana",
    name: "Dana Whitfield",
    email: "dana.whitfield@hotelify.com",
    role: "general_manager",
    title: "General Manager",
    all_properties: false,
    property_codes: ["NYC-MID"],
    approval_limit_cents: 2_500_000,
    requires_mfa: true,
  };
  it("maps role, scope and cents to the UI's shapes", () => {
    expect(membershipFromRow(row)).toEqual({
      memberId: "m1",
      companyId: "c1",
      companyName: "Hotelify Group",
      uiUserId: "u-dana",
      name: "Dana Whitfield",
      email: "dana.whitfield@hotelify.com",
      role: "General Manager",
      title: "General Manager",
      scope: ["NYC-MID"],
      approvalLimit: 25_000,
      requiresMfa: true,
    });
  });
  it("uses the member id when there is no seed key, and 'all' for all properties", () => {
    const m = membershipFromRow({ ...row, seed_key: null, all_properties: true, approval_limit_cents: null });
    expect(m.uiUserId).toBe("m1");
    expect(m.scope).toBe("all");
    expect(m.approvalLimit).toBeNull();
  });
  it("picks the first membership", () => {
    expect(primaryMembership([])).toBeNull();
    expect(primaryMembership([row])?.companyId).toBe("c1");
  });
});

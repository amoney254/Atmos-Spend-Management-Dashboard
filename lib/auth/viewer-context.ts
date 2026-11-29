// Who "me" is in the UI. Pure, so it's shared by the server (DataBoundary)
// and tests.
//   seed      the demo's signed-in user (Amanda Yeung), so the demo looks the same
//   supabase  the signed-in member: their role, property scope and approval limit

import type { DataSourceKind } from "@/lib/env";
import type { User } from "@/lib/types";
import { CURRENT_USER_ID, USERS } from "@/lib/seed/users";
import { DEMO_COMPANY } from "@/lib/db/seed-company";
import { roleRequiresMfa } from "./policy";
import type { Membership, ViewerSummary } from "./types";

export function viewerFromUser(user: User, companyName: string): ViewerSummary {
  return { uiUserId: user.id, name: user.name, email: user.email, role: user.role, title: user.title, companyName, requiresMfa: roleRequiresMfa(user.role), scope: user.scope, approvalLimit: user.approvalLimit };
}

/** The demo viewer: Amanda Yeung, Regional Controller, all properties. */
export const SEED_VIEWER: ViewerSummary = viewerFromUser(USERS.find((u) => u.id === CURRENT_USER_ID)!, DEMO_COMPANY.name);

export function viewerFromMembership(m: Membership): ViewerSummary {
  return { uiUserId: m.uiUserId, name: m.name, email: m.email, role: m.role, title: m.title, companyName: m.companyName, requiresMfa: m.requiresMfa, scope: m.scope, approvalLimit: m.approvalLimit };
}

/**
 * The viewer the UI acts as. Seed mode always uses the demo viewer (even when
 * NEXT_PUBLIC_AUTH_REQUIRED puts a sign-in in front of it); supabase mode uses
 * the signed-in member, or null when there's no membership yet.
 */
export function resolveViewer(source: DataSourceKind, membership: Membership | null | undefined): ViewerSummary | null {
  if (source !== "supabase") return SEED_VIEWER;
  return membership ? viewerFromMembership(membership) : null;
}

/** The viewer as a User row (for helpers like canApprove that take one). */
export function viewerAsUser(v: ViewerSummary, known?: User): User {
  if (known) return known;
  return { id: v.uiUserId, name: v.name, email: v.email, role: v.role, title: v.title, scope: v.scope, approvalLimit: v.approvalLimit, lastActiveAt: "", status: "active" };
}

/** Property codes the viewer may see, or null for all. */
export function viewerPropertyCodes(v: Pick<ViewerSummary, "scope"> | null): string[] | null {
  return !v || v.scope === "all" ? null : v.scope;
}

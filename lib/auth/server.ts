import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { AUTH_REQUIRED } from "@/lib/env";
import type { AuthProvider } from "./provider";
import { createSupabaseAuthProvider } from "./supabase-provider";
import { LOGIN_PATH, MFA_PATH, mfaStep } from "./policy";
import type { Viewer, ViewerSummary } from "./types";

/** The auth provider for this request. The only place that picks Supabase. */
export async function getAuthProvider(): Promise<AuthProvider> {
  return createSupabaseAuthProvider(await createSupabaseServerClient());
}

/** The signed-in viewer for this request (memoized per render), or null. */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  if (!AUTH_REQUIRED) return null;
  const auth = await getAuthProvider();
  const user = await auth.getUser();
  if (!user) return null;
  const [memberships, aal] = await Promise.all([auth.memberships(), auth.getAssurance()]);
  return { user, membership: memberships[0] ?? null, aal };
});

/**
 * For Server Functions and Route Handlers: the viewer, or throws. Checks
 * session, membership and MFA, because the proxy is not a security boundary.
 */
export async function requireViewer(): Promise<Viewer & { membership: NonNullable<Viewer["membership"]> }> {
  const viewer = await getViewer();
  if (!viewer) redirect(LOGIN_PATH);
  if (!viewer.membership) redirect(`${LOGIN_PATH}?error=no_access`);
  if (mfaStep({ requiresMfa: viewer.membership.requiresMfa, currentLevel: viewer.aal.current, nextLevel: viewer.aal.next }) !== "ok") redirect(MFA_PATH);
  return viewer as Viewer & { membership: NonNullable<Viewer["membership"]> };
}

export function viewerSummary(viewer: Viewer | null): ViewerSummary | null {
  const m = viewer?.membership;
  if (!m) return null;
  return { uiUserId: m.uiUserId, name: m.name, email: m.email, role: m.role, title: m.title, companyName: m.companyName, requiresMfa: m.requiresMfa };
}

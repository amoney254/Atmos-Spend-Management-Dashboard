"use client";

import { createContext, useContext, useMemo } from "react";
import type { ViewerSummary } from "@/lib/auth/types";
import type { User } from "@/lib/types";
import { SEED_VIEWER, viewerAsUser } from "@/lib/auth/viewer-context";
import { PROPERTIES } from "@/lib/data/properties";
import type { Property } from "@/lib/types";
import { useUsers } from "@/lib/stores/billpay-store";

const ViewerContext = createContext<ViewerSummary | null>(null);

/**
 * The person using the app: the signed-in member in supabase mode, the demo's
 * Amanda Yeung in seed mode. Falls back to the demo viewer outside a provider
 * (component tests).
 */
export function useViewer(): ViewerSummary {
  return useContext(ViewerContext) ?? SEED_VIEWER;
}

/** The viewer as a User (their row in the members store when it's loaded). */
export function useCurrentUser(): User {
  const viewer = useViewer();
  const users = useUsers();
  return useMemo(() => viewerAsUser(viewer, users.find((u) => u.id === viewer.uiUserId)), [viewer, users]);
}

/**
 * Properties the viewer may see: all of them for an all-properties member,
 * otherwise their scope (a Midtown GM gets Midtown). The database applies the
 * same rule to the data; this keeps pickers and lists in step with it.
 */
export function useVisibleProperties(): Property[] {
  const { scope } = useViewer();
  return useMemo(() => (scope === "all" ? PROPERTIES : PROPERTIES.filter((p) => scope.includes(p.code))), [scope]);
}

export function ViewerProvider({ viewer, children }: { viewer: ViewerSummary | null; children: React.ReactNode }) {
  return <ViewerContext.Provider value={viewer}>{children}</ViewerContext.Provider>;
}

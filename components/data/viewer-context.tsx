"use client";

import { createContext, useContext } from "react";
import type { ViewerSummary } from "@/lib/auth/types";

const ViewerContext = createContext<ViewerSummary | null>(null);

/** The signed-in member when auth is on; null in the seed demo. */
export function useViewer(): ViewerSummary | null {
  return useContext(ViewerContext);
}

export function ViewerProvider({ viewer, children }: { viewer: ViewerSummary | null; children: React.ReactNode }) {
  return <ViewerContext.Provider value={viewer}>{children}</ViewerContext.Provider>;
}

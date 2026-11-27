import { DATA_SOURCE } from "@/lib/env";
import { getViewer, viewerSummary } from "@/lib/auth/server";
import { getRepositories } from "@/lib/server/repositories";
import { ViewerProvider } from "./viewer-context";
import { SupabaseHydrator } from "./supabase-hydrator";

/**
 * Server side of the data layer, rendered once in the root layout. Seed mode:
 * renders children untouched (no cookies read, pages stay static). Supabase
 * mode: provides the viewer and loads members + invoices through the
 * repositories for the signed-in member.
 */
export async function DataBoundary({ children }: { children: React.ReactNode }) {
  if (DATA_SOURCE !== "supabase") return <ViewerProvider viewer={null}>{children}</ViewerProvider>;

  const viewer = await getViewer();
  if (!viewer?.membership) return <ViewerProvider viewer={null}>{children}</ViewerProvider>;

  const repos = await getRepositories();
  const [users, bills] = await Promise.all([repos.org.listMembers(), repos.invoices.list()]);
  return (
    <ViewerProvider viewer={viewerSummary(viewer)}>
      <SupabaseHydrator users={users} bills={bills} />
      {children}
    </ViewerProvider>
  );
}

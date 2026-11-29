import { DATA_SOURCE } from "@/lib/env";
import { getViewer } from "@/lib/auth/server";
import { resolveViewer } from "@/lib/auth/viewer-context";
import { getRepositories } from "@/lib/server/repositories";
import { ViewerProvider } from "./viewer-context";
import { SupabaseHydrator } from "./supabase-hydrator";

/**
 * Server side of the data layer, rendered once in the root layout.
 * Seed mode: the viewer is the demo's Amanda Yeung; no cookies are read, so
 * pages stay static. Supabase mode: the viewer is the signed-in member, and
 * members, invoices, cards and expenses are loaded through the repositories
 * as that member (RLS already limits them to their properties).
 */
export async function DataBoundary({ children }: { children: React.ReactNode }) {
  if (DATA_SOURCE !== "supabase") return <ViewerProvider viewer={resolveViewer(DATA_SOURCE, null)}>{children}</ViewerProvider>;

  const viewer = await getViewer();
  if (!viewer?.membership) return <ViewerProvider viewer={null}>{children}</ViewerProvider>;

  const repos = await getRepositories();
  const [users, bills, cards, cardTxns, statements, expenses, receipts, policies, batches] = await Promise.all([
    repos.org.listMembers(),
    repos.invoices.list(),
    repos.cards.listCards(),
    repos.cards.listTransactions(),
    repos.cards.listStatements(),
    repos.expenses.listExpenses(),
    repos.expenses.listReceipts(),
    repos.expenses.listPolicies(),
    repos.expenses.listReimbursementBatches(),
  ]);
  return (
    <ViewerProvider viewer={resolveViewer(DATA_SOURCE, viewer.membership)}>
      <SupabaseHydrator data={{ users, bills, cards, cardTxns, statements, expenses, receipts, policies, batches }} />
      {children}
    </ViewerProvider>
  );
}

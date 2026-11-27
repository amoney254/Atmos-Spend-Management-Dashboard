import "server-only";
import { DATA_SOURCE } from "@/lib/env";
import { createRepositories, type Repositories } from "@/lib/repositories";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireViewer } from "@/lib/auth/server";

/**
 * Repositories for the current request. In supabase mode this requires a
 * signed-in member (with MFA if their role needs it) and queries as them.
 */
export async function getRepositories(): Promise<Repositories> {
  if (DATA_SOURCE !== "supabase") return createRepositories("seed");
  const viewer = await requireViewer();
  return createRepositories("supabase", { supabase: { client: await createSupabaseServerClient(), companyId: viewer.membership.companyId } });
}

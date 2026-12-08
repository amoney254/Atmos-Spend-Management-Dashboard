import type { DataSourceKind } from "@/lib/env";
import type { Repositories } from "./types";
import { createSeedRepositories, type SeedRepositoryOptions } from "./seed";
import { createSupabaseRepositories, type SpendSupabaseClient } from "./supabase";

export type { Repositories } from "./types";

export type RepositoryDeps = {
  seed?: SeedRepositoryOptions;
  supabase?: { client: SpendSupabaseClient; companyId: string };
};

/**
 * Picks the implementation for a data source. "supabase" needs a client
 * (as the signed-in user) and the company to scope to; "seed" needs nothing.
 */
export function createRepositories(source: DataSourceKind, deps: RepositoryDeps = {}): Repositories {
  if (source === "supabase") {
    if (!deps.supabase) throw new Error("createRepositories: the supabase data source needs a client and a company id");
    return createSupabaseRepositories(deps.supabase.client, deps.supabase.companyId);
  }
  return createSeedRepositories(deps.seed);
}

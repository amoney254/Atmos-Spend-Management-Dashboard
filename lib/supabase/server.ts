import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import type { Database } from "@/lib/db/types";
import { supabasePublicConfig } from "@/lib/env";

export type SpendClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

/**
 * Server Supabase client for Server Components, Server Functions and Route
 * Handlers. Uses the publishable key and the request's session cookies, so
 * every query runs as the signed-in user under RLS. Create one per request.
 */
export async function createSupabaseServerClient() {
  const cookieStore = await cookies();
  const { url, publishableKey } = supabasePublicConfig();
  return createServerClient<Database, "spend">(url, publishableKey, {
    db: { schema: "spend" },
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options);
        } catch {
          // Server Components can't set cookies. The proxy refreshes the
          // session on every request, so this is safe to ignore here.
        }
      },
    },
  });
}

/**
 * Server-only client with the secret (service role) key, for trusted jobs
 * (issuer/bank feeds, Sage sync). Bypasses RLS: never use it to serve a
 * user's request. Reads SUPABASE_SECRET_KEY, which must never be NEXT_PUBLIC_.
 */
export async function createSupabaseServiceClient() {
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!secret) throw new Error("SUPABASE_SECRET_KEY is not set (server-only; see docs/BACKEND.md).");
  const { url } = supabasePublicConfig();
  const { createClient } = await import("@supabase/supabase-js");
  return createClient<Database, "spend">(url, secret, { db: { schema: "spend" }, auth: { persistSession: false, autoRefreshToken: false } });
}

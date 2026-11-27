"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@/lib/db/types";
import { supabasePublicConfig } from "@/lib/env";

let browserClient: ReturnType<typeof createBrowserClient<Database, "spend">> | null = null;

/** Browser Supabase client (publishable key + the user's session cookie). One per tab. */
export function createSupabaseBrowserClient() {
  if (browserClient) return browserClient;
  const { url, publishableKey } = supabasePublicConfig();
  browserClient = createBrowserClient<Database, "spend">(url, publishableKey, { db: { schema: "spend" } });
  return browserClient;
}

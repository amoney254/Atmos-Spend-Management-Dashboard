// Public runtime configuration. NEXT_PUBLIC_* values are inlined at build
// time, so each one must be read with its full literal name.

export type DataSourceKind = "seed" | "supabase";

/** "supabase" only when asked for explicitly; anything else keeps the in-memory seed. */
export function parseDataSource(value: string | undefined): DataSourceKind {
  return value?.trim().toLowerCase() === "supabase" ? "supabase" : "seed";
}

/** Auth is on whenever data comes from Supabase, or when NEXT_PUBLIC_AUTH_REQUIRED=true. */
export function parseAuthRequired(dataSource: DataSourceKind, flag: string | undefined): boolean {
  return dataSource === "supabase" || flag?.trim().toLowerCase() === "true";
}

export const DATA_SOURCE: DataSourceKind = parseDataSource(process.env.NEXT_PUBLIC_DATA_SOURCE);
export const AUTH_REQUIRED: boolean = parseAuthRequired(DATA_SOURCE, process.env.NEXT_PUBLIC_AUTH_REQUIRED);

export function supabasePublicConfig(): { url: string; publishableKey: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !publishableKey) {
    throw new Error("Supabase is not configured: set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (see docs/BACKEND.md).");
  }
  return { url, publishableKey };
}

/** Public origin used to build OAuth / email redirect URLs. */
export function siteUrl(fallbackOrigin?: string): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || fallbackOrigin || "http://localhost:3000").replace(/\/+$/, "");
}

/** Supabase Storage bucket for receipt files (server-side; see supabase/migrations/*_spend_receipts_storage.sql). */
export function receiptsBucket(): string {
  return process.env.SUPABASE_RECEIPTS_BUCKET?.trim() || "receipts";
}

import "server-only";
import { headers } from "next/headers";
import { siteUrl } from "@/lib/env";

/** This request's public origin (NEXT_PUBLIC_SITE_URL wins), for links in emails. */
export async function requestOrigin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "http";
  return siteUrl(host ? `${proto}://${host}` : undefined);
}

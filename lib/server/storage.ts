import "server-only";
import { DATA_SOURCE, receiptsBucket } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createMemoryStorage } from "@/lib/storage/memory";
import { createSupabaseStorage } from "@/lib/storage/supabase";
import type { ObjectStorage } from "@/lib/storage/types";

// One in-memory store per server process for the demo.
let memory: ObjectStorage | null = null;

/** Where receipt files go for this request. The only place that picks a backend. */
export async function getReceiptStorage(): Promise<ObjectStorage> {
  if (DATA_SOURCE === "supabase") return createSupabaseStorage(await createSupabaseServerClient(), receiptsBucket());
  return (memory ??= createMemoryStorage());
}

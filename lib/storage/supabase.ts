import type { SupabaseClient } from "@supabase/supabase-js";
import type { ObjectStorage } from "./types";
import { StorageError } from "./types";

type StorageClient = Pick<SupabaseClient, "storage">;

function wrap(error: { message: string; statusCode?: string | number; status?: number } | null, what: string): void {
  if (!error) return;
  const status = Number(error.statusCode ?? error.status ?? 0);
  const code = status === 404 ? "not_found" : status === 403 || status === 401 ? "forbidden" : status === 413 ? "too_large" : status === 400 ? "invalid" : "error";
  throw new StorageError(`${what}: ${error.message}`, code);
}

/**
 * Supabase Storage bucket behind ObjectStorage. Pass the per-request server
 * client (the signed-in user), so the bucket's storage.objects policies
 * apply: you can only write to your own folder and read receipts you can see.
 */
export function createSupabaseStorage(client: StorageClient, bucket: string): ObjectStorage {
  const b = () => client.storage.from(bucket);
  return {
    kind: "supabase",
    async put({ key, body, contentType }) {
      const { error } = await b().upload(key, body, { contentType, upsert: false });
      wrap(error, "upload");
    },
    async signedUrl(key, expiresInSeconds = 300) {
      const { data, error } = await b().createSignedUrl(key, expiresInSeconds);
      wrap(error, "signed url");
      if (!data?.signedUrl) throw new StorageError(`no object ${key}`, "not_found");
      return data.signedUrl;
    },
    async delete(key) {
      const { error } = await b().remove([key]);
      wrap(error, "delete");
    },
    async exists(key) {
      const slash = key.lastIndexOf("/");
      const { data, error } = await b().list(key.slice(0, slash), { search: key.slice(slash + 1), limit: 1 });
      wrap(error, "list");
      return !!data?.some((o) => o.name === key.slice(slash + 1));
    },
  };
}

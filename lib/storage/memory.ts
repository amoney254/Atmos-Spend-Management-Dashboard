import type { ObjectStorage, PutObjectInput } from "./types";
import { StorageError } from "./types";

type Stored = { body: Uint8Array; contentType: string };

async function bytes(body: PutObjectInput["body"]): Promise<Uint8Array> {
  if (body instanceof Uint8Array) return body;
  if (body instanceof ArrayBuffer) return new Uint8Array(body);
  return new Uint8Array(await body.arrayBuffer());
}

/**
 * In-memory storage for the seed demo and tests. Signed URLs are data: URLs
 * (nothing leaves the process); expiry isn't enforced.
 */
export function createMemoryStorage(): ObjectStorage & { size(): number } {
  const objects = new Map<string, Stored>();
  return {
    kind: "memory",
    async put({ key, body, contentType }) {
      if (!key || key.startsWith("/") || key.includes("..")) throw new StorageError(`invalid key ${key}`, "invalid");
      objects.set(key, { body: await bytes(body), contentType });
    },
    async signedUrl(key) {
      const o = objects.get(key);
      if (!o) throw new StorageError(`no object ${key}`, "not_found");
      return `data:${o.contentType};base64,${Buffer.from(o.body).toString("base64")}`;
    },
    async delete(key) {
      objects.delete(key);
    },
    async exists(key) {
      return objects.has(key);
    },
    size: () => objects.size,
  };
}

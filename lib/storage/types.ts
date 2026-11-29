// Object storage for receipt files, S3-style. Screens and Server Functions
// use this interface only; which backend sits behind it is picked in
// lib/server/storage.ts. Implementations:
//   memory    in-process Map (seed mode, tests)
//   supabase  a Supabase Storage bucket, as the signed-in user (storage RLS)
// An S3 / R2 implementation only needs these four methods.

export type PutObjectInput = { key: string; body: Blob | ArrayBuffer | Uint8Array; contentType: string };

export interface ObjectStorage {
  readonly kind: "memory" | "supabase" | "s3";
  put(input: PutObjectInput): Promise<void>;
  /** A short-lived URL to read the object (default 5 minutes). */
  signedUrl(key: string, expiresInSeconds?: number): Promise<string>;
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
}

export class StorageError extends Error {
  constructor(
    message: string,
    readonly code: "not_found" | "forbidden" | "too_large" | "invalid" | "error"
  ) {
    super(message);
    this.name = "StorageError";
  }
}

// @vitest-environment node
//
// Receipt storage behind the S3-style interface (in-memory and Supabase
// Storage adapters), upload rules, and the server-side invite email.

import { createMemoryStorage } from "@/lib/storage/memory";
import { createSupabaseStorage } from "@/lib/storage/supabase";
import { StorageError } from "@/lib/storage/types";
import { checkReceiptFile, RECEIPT_MAX_BYTES, receiptKey, safeFileName } from "@/lib/storage/receipts";
import { sendInviteEmail } from "@/lib/server/invite-email";
import { emailTokenType } from "@/lib/auth/policy";
import { receiptsBucket } from "@/lib/env";

describe("in-memory storage", () => {
  it("puts, signs, checks and deletes objects", async () => {
    const s = createMemoryStorage();
    await s.put({ key: "c/u/1-r.jpg", body: new TextEncoder().encode("hello"), contentType: "image/jpeg" });
    expect(await s.exists("c/u/1-r.jpg")).toBe(true);
    expect(await s.signedUrl("c/u/1-r.jpg")).toBe(`data:image/jpeg;base64,${Buffer.from("hello").toString("base64")}`);
    await s.put({ key: "c/u/2-r.pdf", body: new Blob(["pdf"]), contentType: "application/pdf" });
    expect(s.size()).toBe(2);
    await s.delete("c/u/1-r.jpg");
    expect(await s.exists("c/u/1-r.jpg")).toBe(false);
    await expect(s.signedUrl("c/u/1-r.jpg")).rejects.toMatchObject({ code: "not_found" });
    await expect(s.put({ key: "../etc/passwd", body: new Uint8Array(), contentType: "text/plain" })).rejects.toBeInstanceOf(StorageError);
  });
});

describe("Supabase Storage adapter", () => {
  function fakeBucket() {
    const calls: unknown[][] = [];
    const objects = new Set<string>();
    const bucket = {
      upload: async (key: string, _body: unknown, opts: unknown) => (calls.push(["upload", key, opts]), objects.has(key) ? { error: { message: "exists", statusCode: "409" } } : (objects.add(key), { error: null })),
      createSignedUrl: async (key: string, ttl: number) => (calls.push(["sign", key, ttl]), objects.has(key) ? { data: { signedUrl: `https://storage.example/${key}?t=${ttl}` }, error: null } : { data: null, error: { message: "Object not found", statusCode: "404" } }),
      remove: async (keys: string[]) => (calls.push(["remove", keys]), keys.forEach((k) => objects.delete(k)), { error: null }),
      list: async (folder: string, opts: { search: string }) => ({ data: [...objects].filter((k) => k.startsWith(`${folder}/`)).map((k) => ({ name: k.slice(folder.length + 1) })).filter((o) => o.name.includes(opts.search)), error: null }),
    };
    const from = vi.fn(() => bucket);
    return { client: { storage: { from } }, calls, from };
  }

  it("uses the configured bucket and never overwrites", async () => {
    const f = fakeBucket();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const s = createSupabaseStorage(f.client as any, "receipts");
    await s.put({ key: "c/u/1-r.jpg", body: new Uint8Array([1]), contentType: "image/jpeg" });
    expect(f.from).toHaveBeenCalledWith("receipts");
    expect(f.calls[0]).toEqual(["upload", "c/u/1-r.jpg", { contentType: "image/jpeg", upsert: false }]);
    await expect(s.put({ key: "c/u/1-r.jpg", body: new Uint8Array([1]), contentType: "image/jpeg" })).rejects.toMatchObject({ code: "error" });
    expect(await s.signedUrl("c/u/1-r.jpg", 60)).toBe("https://storage.example/c/u/1-r.jpg?t=60");
    await expect(s.signedUrl("c/u/missing.jpg")).rejects.toMatchObject({ code: "not_found" });
    expect(await s.exists("c/u/1-r.jpg")).toBe(true);
    await s.delete("c/u/1-r.jpg");
    expect(await s.exists("c/u/1-r.jpg")).toBe(false);
  });

  it("bucket name comes from SUPABASE_RECEIPTS_BUCKET, default receipts", () => {
    expect(receiptsBucket()).toBe("receipts");
    vi.stubEnv("SUPABASE_RECEIPTS_BUCKET", "atmos-receipts");
    expect(receiptsBucket()).toBe("atmos-receipts");
    vi.unstubAllEnvs();
  });
});

describe("receipt upload rules", () => {
  it("keys are <company>/<user>/<random>-<safe name>", () => {
    expect(receiptKey("c1", "u1", "../../My Receipt (1).JPG", "r")).toBe("c1/u1/r-My-Receipt-1.JPG");
    expect(receiptKey("c1", "u1", "a/b\\c.pdf", "r")).toBe("c1/u1/r-c.pdf");
    expect(() => receiptKey("c1/x", "u1", "r.jpg")).toThrow();
    expect(safeFileName("....")).toBe("receipt");
    expect(safeFileName(`${"x".repeat(300)}.pdf`)).toHaveLength(120);
  });

  it("accepts photos and PDFs up to 10 MB", () => {
    expect(checkReceiptFile({ size: 100, type: "image/jpeg", name: "r.jpg" })).toEqual({ ok: true });
    expect(checkReceiptFile({ size: 100, type: "application/pdf", name: "r.pdf" })).toEqual({ ok: true });
    expect(checkReceiptFile({ size: RECEIPT_MAX_BYTES + 1, type: "image/png", name: "r.png" })).toMatchObject({ ok: false, code: "too_large" });
    expect(checkReceiptFile({ size: 100, type: "text/html", name: "r.html" })).toMatchObject({ ok: false, code: "invalid" });
    expect(checkReceiptFile({ size: 0, type: "image/png", name: "r.png" })).toMatchObject({ ok: false, code: "invalid" });
  });
});

describe("invite email (server only, secret key)", () => {
  it("is skipped without a secret key, and says so", async () => {
    vi.stubEnv("SUPABASE_SECRET_KEY", "");
    expect(await sendInviteEmail("a@b.co", "http://localhost:3000/auth/callback")).toEqual({ sent: false, reason: "no_service_key" });
    expect(await sendInviteEmail("a@b.co", "x", null)).toEqual({ sent: false, reason: "no_service_key" });
    vi.unstubAllEnvs();
  });

  it("sends through the admin API with the callback as redirect", async () => {
    const inviteUserByEmail = vi.fn(async () => ({ error: null }));
    expect(await sendInviteEmail("a@b.co", "https://app.example/auth/callback?next=%2Foverview", { inviteUserByEmail })).toEqual({ sent: true });
    expect(inviteUserByEmail).toHaveBeenCalledWith("a@b.co", { redirectTo: "https://app.example/auth/callback?next=%2Foverview" });
  });

  it("treats an existing account as 'sign in now' and reports other failures", async () => {
    expect(await sendInviteEmail("a@b.co", "x", { inviteUserByEmail: async () => ({ error: { message: "A user with this email address has already been registered", status: 422 } }) })).toEqual({ sent: false, reason: "already_registered" });
    expect(await sendInviteEmail("a@b.co", "x", { inviteUserByEmail: async () => ({ error: { message: "smtp down", status: 500 } }) })).toEqual({ sent: false, reason: "error", message: "smtp down" });
    expect(await sendInviteEmail("a@b.co", "x", { inviteUserByEmail: async () => Promise.reject(new Error("network")) })).toEqual({ sent: false, reason: "error", message: "network" });
  });

  it("the auth callback only accepts known email-link types", () => {
    expect(emailTokenType("invite")).toBe("invite");
    expect(emailTokenType("magiclink")).toBe("magiclink");
    expect(emailTokenType("recovery")).toBeNull();
    expect(emailTokenType(null)).toBeNull();
  });
});

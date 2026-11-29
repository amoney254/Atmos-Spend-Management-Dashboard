// Rules for receipt uploads, shared by every storage backend.

export const RECEIPT_MAX_BYTES = 10 * 1024 * 1024;

export const RECEIPT_CONTENT_TYPES: ReadonlySet<string> = new Set(["image/jpeg", "image/png", "image/webp", "image/heic", "application/pdf"]);

/** File name safe for an object key: no folders, no control characters, at most 120 chars, extension kept. */
export function safeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  const cleaned = base.normalize("NFKD").replace(/[^\w.\- ]+/g, "").replace(/\s+/g, "-").replace(/^\.+/, "").slice(-120);
  return cleaned || "receipt";
}

/** Object key: <company>/<auth user>/<random>-<file>. Storage policies check the first two folders. */
export function receiptKey(companyId: string, userId: string, fileName: string, random: string = crypto.randomUUID()): string {
  if (!companyId || !userId || companyId.includes("/") || userId.includes("/")) throw new Error("receiptKey: company and user ids are required");
  return `${companyId}/${userId}/${random}-${safeFileName(fileName)}`;
}

export type ReceiptFileCheck = { ok: true } | { ok: false; code: "too_large" | "invalid"; message: string };

export function checkReceiptFile(file: { size: number; type: string; name: string }): ReceiptFileCheck {
  if (!file.size) return { ok: false, code: "invalid", message: "The file is empty." };
  if (file.size > RECEIPT_MAX_BYTES) return { ok: false, code: "too_large", message: "Receipts can be up to 10 MB." };
  if (!RECEIPT_CONTENT_TYPES.has(file.type)) return { ok: false, code: "invalid", message: "Upload a photo (JPEG, PNG, WebP, HEIC) or a PDF." };
  return { ok: true };
}

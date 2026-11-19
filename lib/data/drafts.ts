import type { Bill, DraftField } from "@/lib/types";

export const DRAFT_FIELD_LABEL: Record<DraftField, string> = {
  vendor: "Vendor",
  invoiceNumber: "Invoice number",
  invoiceDate: "Invoice date",
  dueDate: "Due date",
  total: "Total",
  property: "Property or allocation",
  glAccount: "GL account",
  subtotal: "Subtotal",
  tax: "Tax",
  lineItems: "Line items",
  poNumber: "PO number",
  description: "Description",
  netTerms: "Net terms",
  department: "Department",
  period: "Period",
  method: "Pay with",
  payDate: "Pay date",
  attachment: "Attachment",
  outlet: "Outlet",
  remitTo: "Remit-to address",
  vendorContact: "Vendor contact",
  receivedVia: "Source",
  currency: "Currency",
};

export const DRAFT_FIELDS = Object.keys(DRAFT_FIELD_LABEL) as DraftField[];

/** Required before a draft can be submitted for approval. */
export const REQUIRED_DRAFT_FIELDS: DraftField[] = ["vendor", "invoiceNumber", "invoiceDate", "dueDate", "total", "property", "glAccount"];

function absent(b: Bill, f: DraftField): boolean {
  switch (f) {
    case "vendor":
      return !b.vendorId;
    case "invoiceNumber":
      return !b.invoiceNumber;
    case "invoiceDate":
      return !b.invoiceDate;
    case "dueDate":
      return !b.dueDate;
    case "total":
      return !(b.total > 0);
    case "property":
      return !b.propertyCode && !b.allocation;
    case "glAccount":
      return !b.glAccount;
    case "lineItems":
      return b.lineItems.length === 0;
    case "attachment":
      return b.attachments.length === 0;
    default:
      return false;
  }
}

export function missingDraftFields(b: Bill): DraftField[] {
  const listed = new Set(b.draftMissing ?? []);
  return DRAFT_FIELDS.filter((f) => listed.has(f) || absent(b, f));
}

export function missingRequiredFields(b: Bill): DraftField[] {
  return missingDraftFields(b).filter((f) => REQUIRED_DRAFT_FIELDS.includes(f));
}

export function draftCompleteness(b: Bill): { complete: number; total: number } {
  return { complete: DRAFT_FIELDS.length - missingDraftFields(b).length, total: DRAFT_FIELDS.length };
}

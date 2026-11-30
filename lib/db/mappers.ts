// Conversions between the UI's domain types (lib/types.ts, dollars) and the
// `spend` schema rows (lib/db/types.ts, integer cents). Pure functions: the
// seed generator uses the "to row" direction, the Supabase repositories use
// "from row". __tests__/db-mappers.test.ts checks every seed invoice
// round-trips unchanged.

import type { Allocation, ApprovalStep, Bill, BillPayment, BillStatus, PaymentMethod, PaymentRail, Property, PropertyCode, Role, User } from "@/lib/types";
import { computeFlexPay } from "@/lib/logic/flexpay";
import type { ApprovalRow, InvoiceLineItemRow, InvoiceRow, InvoiceStatus, Json, MemberRole, MemberRow, PaymentMethodDb, PropertyRow } from "./types";
import { centsToDollars, dollarsToCents, nullableCentsToDollars, nullableDollarsToCents } from "./cents";

// --- Roles -----------------------------------------------------------------

export const ROLE_TO_DB: Record<Role, MemberRole> = {
  Admin: "admin",
  CFO: "cfo",
  "Regional Controller": "regional_controller",
  "AP Manager": "ap_manager",
  "AP Clerk": "ap_clerk",
  "General Manager": "general_manager",
  "Department Head": "department_head",
  Viewer: "viewer",
};

export const ROLE_FROM_DB: Record<MemberRole, Role> = Object.fromEntries(Object.entries(ROLE_TO_DB).map(([ui, db]) => [db, ui])) as Record<MemberRole, Role>;

// --- Invoice status --------------------------------------------------------

export function statusToDb(s: BillStatus): InvoiceStatus {
  return s.replace("-", "_") as InvoiceStatus;
}

export function statusFromDb(s: InvoiceStatus): BillStatus {
  return s.replace("_", "-") as BillStatus;
}

// --- Payment method --------------------------------------------------------

export type PaymentColumns = Pick<InvoiceRow, "payment_method" | "payment_rail" | "flexpay_term_days" | "pay_date">;

/** UI method + rail → the DB's ACH / wire / check / FlexPay. */
export function paymentToDb(p: Pick<BillPayment, "method" | "rail" | "payDate">): PaymentColumns {
  if (p.method === "flexpay30" || p.method === "flexpay60") {
    return { payment_method: "flexpay", payment_rail: null, flexpay_term_days: p.method === "flexpay30" ? 30 : 60, pay_date: p.payDate };
  }
  const rail = p.rail ?? null;
  const method: PaymentMethodDb = rail?.startsWith("wire") ? "wire" : rail === "paper-check" ? "check" : "ach";
  return { payment_method: method, payment_rail: rail, flexpay_term_days: null, pay_date: p.payDate };
}

export function paymentMethodFromDb(row: Pick<InvoiceRow, "payment_method" | "flexpay_term_days">): PaymentMethod {
  if (row.payment_method === "flexpay") return row.flexpay_term_days === 60 ? "flexpay60" : "flexpay30";
  return "ach";
}

type PaymentExtras = { vendorArrivalDate?: string; traceNumber?: string; settledDate?: string };

function paymentFromDb(row: InvoiceRow, total: number, extras: PaymentExtras): BillPayment {
  const method = paymentMethodFromDb(row);
  const payDate = row.pay_date ?? row.due_date;
  const term = method === "flexpay30" ? 30 : method === "flexpay60" ? 60 : null;
  return {
    method,
    ...(row.payment_rail ? { rail: row.payment_rail as PaymentRail } : {}),
    payDate,
    vendorArrivalDate: extras.vendorArrivalDate ?? payDate,
    flexpay: term ? computeFlexPay(total, term, payDate) : undefined,
    ...(extras.traceNumber !== undefined ? { traceNumber: extras.traceNumber } : {}),
    ...(extras.settledDate !== undefined ? { settledDate: extras.settledDate } : {}),
  };
}

// --- Members ---------------------------------------------------------------

export function memberToUser(row: MemberRow, propertyCodes: string[]): User {
  return {
    id: row.seed_key ?? row.id,
    name: row.name,
    email: row.email,
    role: ROLE_FROM_DB[row.role],
    title: row.title,
    scope: row.all_properties ? "all" : (propertyCodes as PropertyCode[]),
    approvalLimit: nullableCentsToDollars(row.approval_limit_cents),
    lastActiveAt: row.last_active_at ?? row.created_at,
    status: row.status,
  };
}

// --- Properties ------------------------------------------------------------

type PropertyDetails = Pick<Property, "typicalOccupancyOctober" | "occupancySameMonthLastYear" | "occupancyByMonth" | "occupiedRoomNightsClosedMonth" | "headcount"> & {
  budgetCostPerOccupiedRoomCents: Record<string, number>;
};

export function propertyDetailsToDb(p: Property): PropertyDetails {
  return {
    typicalOccupancyOctober: p.typicalOccupancyOctober,
    occupancySameMonthLastYear: p.occupancySameMonthLastYear,
    occupancyByMonth: p.occupancyByMonth,
    occupiedRoomNightsClosedMonth: p.occupiedRoomNightsClosedMonth,
    headcount: p.headcount,
    budgetCostPerOccupiedRoomCents: Object.fromEntries(Object.entries(p.budgetCostPerOccupiedRoom).map(([d, v]) => [d, dollarsToCents(v as number)])),
  };
}

export function propertyFromDb(row: PropertyRow, gmUserId: string): Property {
  const d = row.details as unknown as PropertyDetails;
  return {
    code: row.code as PropertyCode,
    name: row.name,
    shortName: row.short_name,
    city: row.city,
    state: row.state,
    region: row.region as Property["region"],
    brand: row.brand as Property["brand"],
    rooms: row.rooms,
    gmUserId,
    typicalOccupancyOctober: d.typicalOccupancyOctober,
    occupancySameMonthLastYear: d.occupancySameMonthLastYear,
    occupancyByMonth: d.occupancyByMonth,
    occupiedRoomNightsClosedMonth: d.occupiedRoomNightsClosedMonth,
    headcount: d.headcount,
    outlets: row.outlets as Property["outlets"],
    budgetCostPerOccupiedRoom: Object.fromEntries(Object.entries(d.budgetCostPerOccupiedRoomCents ?? {}).map(([k, c]) => [k, centsToDollars(c)])),
  };
}

// --- Invoices --------------------------------------------------------------

/** Bill keys stored in their own columns or tables; everything else goes in invoices.details. */
const BILL_COLUMNS = new Set([
  "id", "vendorId", "invoiceNumber", "poNumber", "propertyCode", "allocation", "department", "glAccount", "description",
  "lineItems", "subtotal", "tax", "total", "receivedVia", "receivedAt", "invoiceDate", "dueDate", "netTerms", "period",
  "status", "payment", "flags", "approvals", "threeWayMatch",
]);

type DbAllocation = { rule: Allocation["rule"]; splits: { propertyCode: PropertyCode; percent: number; amountCents: number }[] };
type DbThreeWay = {
  po: { number: string; raisedBy: string; raisedAt: string; amountCents: number } | null;
  receiving: Bill["threeWayMatch"]["receiving"];
  invoiceTotalCents: number;
};
type InvoiceDetails = Record<string, unknown> & { threeWayMatch: DbThreeWay; payment: PaymentExtras; approvalRoles: Role[] };

/** Resolves UI ids (seed keys like "u-amanda", "V-001", "NYC-MID") to row ids. */
export type IdResolver = {
  member(uiId: string): string | null;
  vendor(uiId: string): string | null;
  property(code: string): string | null;
};

export type InvoiceRows = {
  invoice: Omit<InvoiceRow, "created_at" | "updated_at">;
  lineItems: Omit<InvoiceLineItemRow, "id" | "created_at">[];
  approvals: Omit<ApprovalRow, "id">[];
};

export function billToRows(bill: Bill, invoiceId: string, companyId: string, ids: IdResolver): InvoiceRows {
  const details: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(bill)) if (!BILL_COLUMNS.has(k) && v !== undefined) details[k] = v;
  const twm = bill.threeWayMatch;
  details.threeWayMatch = {
    po: twm.po ? { number: twm.po.number, raisedBy: twm.po.raisedBy, raisedAt: twm.po.raisedAt, amountCents: dollarsToCents(twm.po.amount) } : null,
    receiving: twm.receiving,
    invoiceTotalCents: dollarsToCents(twm.invoiceTotal),
  } satisfies DbThreeWay;
  details.payment = {
    vendorArrivalDate: bill.payment.vendorArrivalDate,
    ...(bill.payment.traceNumber !== undefined ? { traceNumber: bill.payment.traceNumber } : {}),
    ...(bill.payment.settledDate !== undefined ? { settledDate: bill.payment.settledDate } : {}),
  } satisfies PaymentExtras;
  details.approvalRoles = bill.approvals.map((s) => s.role);

  const allocation: DbAllocation | null = bill.allocation
    ? { rule: bill.allocation.rule, splits: bill.allocation.splits.map((s) => ({ propertyCode: s.propertyCode, percent: s.percent, amountCents: dollarsToCents(s.amount) })) }
    : null;

  const chain = bill.approvals.map((s) => {
    const id = ids.member(s.userId);
    if (!id) throw new Error(`billToRows: unknown approver ${s.userId} on ${bill.id}`);
    return id;
  });

  const invoice: InvoiceRows["invoice"] = {
    id: invoiceId,
    company_id: companyId,
    seed_key: bill.id,
    vendor_id: bill.vendorId ? ids.vendor(bill.vendorId) : null,
    invoice_number: bill.invoiceNumber,
    po_number: bill.poNumber ?? null,
    property_id: bill.propertyCode ? ids.property(bill.propertyCode) : null,
    allocated_property_ids: (bill.allocation?.splits ?? []).map((s) => ids.property(s.propertyCode)).filter((x): x is string => !!x),
    allocation: allocation as unknown as Json,
    department: bill.department,
    gl_account_code: bill.glAccount,
    description: bill.description,
    currency: "USD",
    subtotal_cents: dollarsToCents(bill.subtotal),
    tax_cents: dollarsToCents(bill.tax),
    total_cents: dollarsToCents(bill.total),
    received_via: bill.receivedVia,
    received_at: bill.receivedAt,
    invoice_date: bill.invoiceDate,
    due_date: bill.dueDate,
    net_terms: bill.netTerms,
    period: bill.period,
    status: statusToDb(bill.status),
    ...paymentToDb(bill.payment),
    approval_chain: chain,
    approval_round: 1,
    flags: bill.flags,
    details: details as Json,
    created_by: ids.member(bill.createdBy),
  };

  const lineItems = bill.lineItems.map((li, position) => ({
    company_id: companyId,
    invoice_id: invoiceId,
    position,
    description: li.description,
    quantity: li.quantity,
    unit: li.unit,
    unit_price_cents: dollarsToCents(li.unitPrice),
    amount_cents: dollarsToCents(li.amount),
  }));

  const approvals = bill.approvals.flatMap((s, step) =>
    (s.status === "approved" || s.status === "skipped")
      ? [{ company_id: companyId, invoice_id: invoiceId, round: 1, step_index: step, approver_member_id: chain[step], approver_role: ROLE_TO_DB[s.role], decision: s.status, note: s.status === "skipped" ? "over_limit" : null, via: null, decided_at: s.at ?? bill.receivedAt }]
      : []
  );

  return { invoice, lineItems, approvals };
}

/** Maps row ids back to the UI's ids (seed keys when present). */
export type UiIdLookup = {
  member(rowId: string): string;
  vendor(rowId: string): string;
  property(rowId: string): PropertyCode | undefined;
  /** UI role for a member (used for steps not yet approved). */
  memberRole(rowId: string): Role | undefined;
};

export function rowsToBill(row: InvoiceRow, lineItems: InvoiceLineItemRow[], approvals: ApprovalRow[], ui: UiIdLookup): Bill {
  const details = (row.details ?? {}) as InvoiceDetails;
  const { threeWayMatch: twm, payment: payExtras = {}, approvalRoles = [], ...rest } = details;
  const total = centsToDollars(row.total_cents);
  const status = statusFromDb(row.status);

  const roundRows = approvals.filter((a) => a.round === row.approval_round);
  const approvedByStep = new Map(roundRows.filter((a) => a.decision === "approved" || a.decision === "skipped").map((a) => [a.step_index, a]));
  let pendingSet = false;
  const steps: ApprovalStep[] = row.approval_chain.map((memberId, i) => {
    const done = approvedByStep.get(i);
    const role = (done ? ROLE_FROM_DB[done.approver_role] : approvalRoles[i]) ?? ui.memberRole(memberId) ?? "Viewer";
    if (done) return { userId: ui.member(memberId), role, status: done.decision === "skipped" ? "skipped" : "approved", ...(done.decision === "skipped" ? { reason: "over_limit" as const } : {}), at: done.decided_at };
    if (status === "needs-approval" && !pendingSet) {
      pendingSet = true;
      return { userId: ui.member(memberId), role, status: "pending" };
    }
    return { userId: ui.member(memberId), role, status: "waiting" };
  });

  // Decisions made in the app after the invoice was loaded show up in its history.
  const seededHistory = (rest.history as Bill["history"] | undefined) ?? [];
  const newest = seededHistory.length ? Math.max(...seededHistory.map((h) => Date.parse(h.timestamp))) : -Infinity;
  const live = approvals
    .filter((a) => Date.parse(a.decided_at) > newest)
    .sort((a, b) => Date.parse(b.decided_at) - Date.parse(a.decided_at))
    .map((a) => ({
      actor: ui.member(a.approver_member_id),
      action: a.decision === "approved" ? (a.via ? `Approved from ${a.via}` : "Approved") : a.decision === "skipped" ? "Skipped, over limit" : "Sent back",
      timestamp: a.decided_at,
      ...(a.note ? { detail: a.note } : {}),
    }));

  const allocation = row.allocation as unknown as DbAllocation | null;

  const bill = {
    ...rest,
    id: row.seed_key ?? row.id,
    vendorId: row.vendor_id ? ui.vendor(row.vendor_id) : null,
    invoiceNumber: row.invoice_number,
    ...(row.po_number !== null ? { poNumber: row.po_number } : {}),
    ...(row.property_id ? { propertyCode: ui.property(row.property_id) } : {}),
    ...(allocation ? { allocation: { rule: allocation.rule, splits: allocation.splits.map((s) => ({ propertyCode: s.propertyCode, percent: s.percent, amount: centsToDollars(s.amountCents) })) } } : {}),
    department: row.department,
    glAccount: row.gl_account_code,
    description: row.description,
    lineItems: [...lineItems]
      .sort((a, b) => a.position - b.position)
      .map((li) => ({ description: li.description, quantity: Number(li.quantity), unit: li.unit, unitPrice: centsToDollars(li.unit_price_cents), amount: centsToDollars(li.amount_cents) })),
    subtotal: centsToDollars(row.subtotal_cents),
    tax: centsToDollars(row.tax_cents),
    total,
    receivedVia: row.received_via,
    receivedAt: row.received_at,
    invoiceDate: row.invoice_date,
    dueDate: row.due_date,
    netTerms: row.net_terms as Bill["netTerms"],
    period: row.period,
    status,
    payment: paymentFromDb(row, total, payExtras),
    flags: row.flags as Bill["flags"],
    threeWayMatch: {
      po: twm?.po ? { number: twm.po.number, raisedBy: twm.po.raisedBy, raisedAt: twm.po.raisedAt, amount: centsToDollars(twm.po.amountCents) } : null,
      receiving: twm?.receiving ?? null,
      invoiceTotal: twm ? centsToDollars(twm.invoiceTotalCents) : total,
    },
    approvals: steps,
    history: [...live, ...seededHistory],
  } as Bill;
  return bill;
}

export { nullableDollarsToCents };

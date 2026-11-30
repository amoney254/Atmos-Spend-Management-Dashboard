"use client";

import { paymentLabel, railArrivalDate } from "@/lib/logic/rails";

import { useMemo } from "react";
import type { Allocation, ApprovalStep, Bill, Connection, Department, DraftField, PaymentMethod, PaymentRail, PropertyCode, RecurringBill, User, Vendor, VendorRequest, WorkflowRule } from "@/lib/types";
import { BILLS, VENDORS } from "@/lib/seed/bills";
import { VENDOR_REQUESTS } from "@/lib/seed/vendor-requests";
import { RECURRING_BILLS } from "@/lib/seed/recurring";
import { WORKFLOW_RULES } from "@/lib/seed/workflow-rules";
import { CONNECTIONS } from "@/lib/seed/connections";
import { USERS } from "@/lib/seed/users";
import { PROPERTIES } from "@/lib/seed/properties";
import { TODAY } from "@/lib/seed/now";
import { actionTimestamp } from "@/lib/seed/clock";
import { addDays, type ISODate } from "@/lib/dates";
import { achArrivalDate, defaultPayDate } from "@/lib/logic/business-days";
import { computeFlexPay, termOf } from "@/lib/logic/flexpay";
import { routeBillApprovals } from "@/lib/logic/approval-rules";
import { resolveApprovalChain } from "@/lib/logic/approvals";
import { createStore } from "./create-store";
import { addSageVendor } from "./sage-store";
import { mulberry32, rangeInt } from "@/lib/seed/rng";
import { SEED_NOW } from "@/lib/seed/now";

export const billsStore = createStore<Bill[]>(BILLS);
export const vendorsStore = createStore<Vendor[]>(VENDORS);
export const vendorRequestsStore = createStore<VendorRequest[]>(VENDOR_REQUESTS);
export const recurringStore = createStore<RecurringBill[]>(RECURRING_BILLS);
export const rulesStore = createStore<WorkflowRule[]>(WORKFLOW_RULES);
export const connectionsStore = createStore<Connection[]>(CONNECTIONS);
export const usersStore = createStore<User[]>(USERS);

export const useBills = billsStore.useStore;
export const useVendors = vendorsStore.useStore;
export const useVendorRequests = vendorRequestsStore.useStore;
export const useRecurring = recurringStore.useStore;
export const useRules = rulesStore.useStore;
export const useConnections = connectionsStore.useStore;
export const useUsers = usersStore.useStore;

export function useBill(id: string): Bill | undefined {
  const bills = useBills();
  return useMemo(() => bills.find((b) => b.id === id), [bills, id]);
}

function patchBill(id: string, f: (b: Bill) => Bill) {
  billsStore.setState((bills) => bills.map((b) => (b.id === id ? f(b) : b)));
}

function gmFor(bill: Pick<Bill, "propertyCode" | "allocation">): string | null {
  return bill.propertyCode ? PROPERTIES.find((p) => p.code === bill.propertyCode)?.gmUserId ?? null : null;
}

function vendorIsNew(bill: Bill, bills: Bill[]): boolean {
  if (!bill.vendorId) return false;
  return !bills.some((b) => b.id !== bill.id && b.vendorId === bill.vendorId && b.status !== "draft" && b.status !== "void" && b.invoiceDate <= bill.invoiceDate);
}

/** Approval chain for a bill using the live workflow rules and users. */
export function chainForBill(bill: Bill, bills: Bill[] = billsStore.getState(), rules: WorkflowRule[] = rulesStore.getState(), users: User[] = usersStore.getState()) {
  return resolveApprovalChain(bill, rules, users, { gmUserIdFor: gmFor, vendorIsNew: vendorIsNew(bill, bills) });
}

/** Recomputes the bill's steps after a change, keeping approvals already given. */
function rechain(bill: Bill): ApprovalStep[] {
  const chain = chainForBill(bill);
  const prior = new Map(bill.approvals.map((s) => [s.userId, s]));
  let pendingSet = false;
  return chain.map((s) => {
    const p = prior.get(s.userId);
    if (p?.status === "approved" || p?.status === "skipped") return { ...p, role: s.role };
    if (!pendingSet && bill.status === "needs-approval") {
      pendingSet = true;
      return { userId: s.userId, role: s.role, status: "pending" };
    }
    return { userId: s.userId, role: s.role, status: "waiting" };
  });
}

export function paymentFor(total: number, method: PaymentMethod, payDate: ISODate, rail?: PaymentRail): Bill["payment"] {
  const term = termOf(method);
  const r = method === "ach" && rail && rail !== "ach-standard" ? rail : undefined;
  return { method, ...(r ? { rail: r } : {}), payDate, vendorArrivalDate: r ? railArrivalDate(r, payDate) : achArrivalDate(payDate), flexpay: term ? computeFlexPay(total, term, payDate) : undefined };
}

const METHOD_LABEL: Record<PaymentMethod, string> = { ach: "ACH", flexpay30: "FlexPay 30", flexpay60: "FlexPay 60" };

function shortDate(iso: ISODate): string {
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
}

function history(b: Bill, actor: string, action: string, detail?: string): Bill["history"] {
  return [{ actor, action, timestamp: actionTimestamp(), detail }, ...b.history];
}

/** Changes pay method and/or pay date. Fees and dates come from computeFlexPay. */
export function setBillPayment(id: string, method: PaymentMethod, payDate: ISODate, actor = "u-amanda", rail?: PaymentRail) {
  patchBill(id, (b) => {
    const next = { ...b, payment: paymentFor(b.total, method, payDate, rail) };
    const changed = paymentLabel(b.payment) !== paymentLabel(next.payment);
    next.approvals = b.status === "needs-approval" ? rechain(next) : b.approvals;
    if (changed || b.payment.payDate !== payDate) next.history = history(b, actor, changed ? `Changed pay method to ${paymentLabel(next.payment)}` : `Changed pay date to ${shortDate(payDate)}`);
    return routeBillApprovals(next, usersStore.getState());
  });
}

export type ApproveOutcome = { kind: "scheduled"; bill: Bill } | { kind: "next"; nextApproverId: string; bill: Bill };

/** Approves the current step. Moves to the next approver or schedules the payment. */
/** Approves the actor's pending step. `via` records where it was approved from ("Microsoft Teams"). */
export function approveBill(id: string, actor: string, via?: string): ApproveOutcome | null {
  let outcome: ApproveOutcome | null = null;
  patchBill(id, (original) => {
    const b = routeBillApprovals(original, usersStore.getState());
    if (b.createdBy === actor || b.approvals.some((s) => s.userId === actor && s.status === "approved")) return b;
    const idx = b.approvals.findIndex((s) => s.status === "pending" && s.userId === actor);
    if (idx === -1) return b;
    const ts = actionTimestamp();
    const approvals = b.approvals.map((s, i) => (i === idx ? { ...s, status: "approved" as const, at: ts } : s));
    const nextIdx = approvals.findIndex((s, i) => i > idx && s.status === "waiting");
    let next: Bill;
    if (nextIdx !== -1) {
      approvals[nextIdx] = { ...approvals[nextIdx], status: "pending" };
      next = { ...b, approvals, history: history(b, actor, via ? `Approved from ${via}` : "Approved", `Sent to ${USERS.find((u) => u.id === approvals[nextIdx].userId)?.name}`) };
      outcome = { kind: "next", nextApproverId: approvals[nextIdx].userId, bill: next };
    } else {
      const h = history(b, actor, via ? `Approved from ${via}` : "Approved");
      next = {
        ...b,
        approvals,
        status: "scheduled",
        paymentStatus: "scheduled",
        history: [{ actor: "system", action: `Scheduled ${paymentLabel(b.payment)} for ${shortDate(b.payment.payDate)}`, timestamp: ts, detail: b.payment.flexpay ? `Fee $${b.payment.flexpay.fee.toFixed(2)} · repay ${shortDate(b.payment.flexpay.repayDate)}` : undefined }, ...h],
      };
      outcome = { kind: "scheduled", bill: next };
    }
    return next;
  });
  return outcome;
}

export function sendBackBill(id: string, actor: string, note: string) {
  patchBill(id, (b) => ({
    ...b,
    status: "sent-back",
    approvals: b.approvals.map((s) => ((s.status === "approved" || s.status === "skipped") ? s : { ...s, status: "waiting" as const })),
    notes: [note, ...b.notes],
    history: history(b, actor, "Sent back", note),
  }));
}

export function addBillNote(id: string, actor: string, note: string) {
  patchBill(id, (b) => ({ ...b, notes: [note, ...b.notes], history: history(b, actor, "Added a note", note) }));
}

export function cancelBillPayment(id: string, actor: string) {
  patchBill(id, (b) => {
    const approvals = b.approvals.map((s, i) => (i === b.approvals.length - 1 ? { userId: s.userId, role: s.role, status: "pending" as const } : s));
    return { ...b, status: "needs-approval", paymentStatus: undefined, approvals, history: history(b, actor, "Cancelled payment", `${METHOD_LABEL[b.payment.method]} on ${shortDate(b.payment.payDate)}`) };
  });
}

export function retryBillPayment(id: string, actor: string, payDate: ISODate, accountLabel: string) {
  patchBill(id, (b) => ({
    ...b,
    status: "scheduled",
    paymentStatus: "scheduled",
    returnCode: undefined,
    payment: { ...paymentFor(b.total, b.payment.method, payDate) },
    history: history(b, actor, "Retried payment", `${shortDate(payDate)} from ${accountLabel}`),
  }));
}

export type CodingPatch = { glAccount?: string; department?: Department; propertyCode?: PropertyCode | undefined; allocation?: Allocation | undefined; period?: string; outletId?: string | undefined };

export function updateBillCoding(id: string, patch: CodingPatch, actor = "u-amanda") {
  patchBill(id, (b) => {
    const next: Bill = { ...b, ...patch };
    if ("allocation" in patch && patch.allocation) next.propertyCode = undefined;
    if ("propertyCode" in patch && patch.propertyCode) next.allocation = undefined;
    next.approvals = b.status === "needs-approval" ? rechain(next) : b.approvals;
    if (b.draftMissing) {
      const filled = new Set<DraftField>();
      if (patch.glAccount) filled.add("glAccount").add("department");
      if (patch.propertyCode || patch.allocation) filled.add("property");
      if (patch.period) filled.add("period");
      next.draftMissing = b.draftMissing.filter((f) => !filled.has(f));
    }
    const what = patch.glAccount ? `Coded to GL ${patch.glAccount}` : patch.allocation ? "Changed allocation" : patch.propertyCode ? "Changed property" : patch.period ? `Changed period to ${patch.period}` : "Updated coding";
    next.history = history(b, actor, what);
    return routeBillApprovals(next, usersStore.getState());
  });
}

// --- Drafts ---------------------------------------------------------------

export const DRAFT_REQUIRED: DraftField[] = ["vendor", "invoiceNumber", "invoiceDate", "dueDate", "total", "property", "glAccount"];

let draftSeq = 0;

/** A dropped file becomes a partially filled draft. */
export function createDraftFromUpload(fileName: string): Bill {
  draftSeq += 1;
  const r = mulberry32(900 + draftSeq);
  const vendors = vendorsStore.getState().filter((v) => v.status === "active");
  const vendor = vendors[rangeInt(r, 0, vendors.length - 1)];
  const total = Math.round((800 + r() * 9_000) * 100) / 100;
  const invoiceDate = addDays(TODAY, -rangeInt(r, 0, 3));
  const id = `B-${2000 + draftSeq}`;
  const bill: Bill = {
    id,
    vendorId: vendor.id,
    invoiceNumber: `${vendor.initials}-${rangeInt(r, 10_000, 99_999)}`,
    department: vendor.category,
    glAccount: "",
    description: "",
    lineItems: [{ description: "Invoice total", quantity: 1, unit: "ea", unitPrice: total, amount: total }],
    subtotal: total,
    tax: 0,
    total,
    receivedVia: "upload",
    receivedAt: actionTimestamp(),
    invoiceDate,
    dueDate: addDays(invoiceDate, 30),
    netTerms: vendor.netTerms,
    period: TODAY.slice(0, 7),
    status: "draft",
    payment: paymentFor(total, "ach", defaultPayDate(addDays(invoiceDate, 30), SEED_NOW)),
    flags: [],
    missingItems: [],
    threeWayMatch: { po: null, receiving: null, invoiceTotal: total },
    approvals: [],
    notes: [],
    history: [{ actor: "u-amanda", action: "Uploaded", timestamp: actionTimestamp(), detail: fileName }],
    attachments: [{ fileName, pages: 1 }],
    createdBy: "u-amanda",
    draftMissing: ["glAccount", "property", "poNumber", "description", "outlet"],
  };
  billsStore.setState((bills) => [bill, ...bills]);
  return bill;
}

/** "New bill": an empty draft with every required field still to fill. */
export function createBlankDraft(): Bill {
  const bill = createDraftFromUpload("Manual entry");
  const blank: Bill = {
    ...bill,
    vendorId: null,
    invoiceNumber: "",
    total: 0,
    subtotal: 0,
    lineItems: [],
    attachments: [],
    receivedVia: "upload",
    history: [{ actor: "u-amanda", action: "Created invoice", timestamp: actionTimestamp() }],
    draftMissing: ["vendor", "invoiceNumber", "total", "property", "glAccount", "poNumber", "description", "attachment"],
  };
  billsStore.setState((bills) => bills.map((b) => (b.id === bill.id ? blank : b)));
  return blank;
}

export function updateDraft(id: string, patch: Partial<Bill>, filled: DraftField[] = []) {
  patchBill(id, (b) => {
    const next: Bill = { ...b, ...patch };
    if (patch.total !== undefined) {
      next.subtotal = patch.total;
      next.lineItems = [{ description: "Invoice total", quantity: 1, unit: "ea", unitPrice: patch.total, amount: patch.total }];
      next.payment = paymentFor(patch.total, b.payment.method, b.payment.payDate);
      next.threeWayMatch = { ...b.threeWayMatch, invoiceTotal: patch.total };
    }
    if (patch.dueDate) next.payment = paymentFor(next.total, b.payment.method, defaultPayDate(patch.dueDate, SEED_NOW));
    if (patch.propertyCode) next.allocation = undefined;
    next.draftMissing = (b.draftMissing ?? []).filter((f) => !filled.includes(f));
    return next;
  });
}

export function submitDraft(id: string, actor: string) {
  patchBill(id, (b) => {
    const pending: Bill = { ...b, status: "needs-approval", draftMissing: undefined };
    const approvals = chainForBill(pending).map((s, i) => ({ userId: s.userId, role: s.role, status: i === 0 ? ("pending" as const) : ("waiting" as const) }));
    return routeBillApprovals({ ...pending, approvals, history: history(b, actor, "Submitted for approval") }, usersStore.getState());
  });
}

export function resubmitBill(id: string, actor: string) {
  patchBill(id, (b) => {
    const pending: Bill = { ...b, status: "needs-approval" };
    return routeBillApprovals({ ...pending, approvals: rechain({ ...pending, approvals: [] }), history: history(b, actor, "Resubmitted for approval") }, usersStore.getState());
  });
}

// --- Vendors --------------------------------------------------------------

export type NewVendorInput = {
  name: string;
  category: Department;
  contactName: string;
  email: string;
  phone: string;
  address: string;
  netTerms: Vendor["netTerms"];
  defaultMethod: PaymentMethod;
  bankName: string;
  routing: string;
  account: string;
  w9Uploaded: boolean;
};

export function addVendor(input: NewVendorInput, actor: string): Vendor {
  const vendors = vendorsStore.getState();
  const id = `V-${String(vendors.length + 1).padStart(3, "0")}`;
  const ts = actionTimestamp();
  const words = input.name.split(/\s+/).filter(Boolean);
  const vendor: Vendor = {
    id,
    name: input.name,
    initials: (words.length > 1 ? words[0][0] + words[1][0] : input.name.slice(0, 2)).toUpperCase(),
    category: input.category,
    city: input.address.split(",").slice(-2, -1)[0]?.trim() ?? "",
    state: input.address.split(",").slice(-1)[0]?.trim() ?? "",
    status: "pending-approval",
    netTerms: input.netTerms,
    defaultMethod: input.defaultMethod,
    bank: { bankName: input.bankName, routingLast4: input.routing.slice(-4), accountLast4: input.account.slice(-4), verifiedAt: ts, lastChangedAt: ts },
    bankHistory: [{ at: ts, bankName: input.bankName, accountLast4: input.account.slice(-4), changedBy: actor }],
    w9: input.w9Uploaded ? "on-file" : "missing",
    certificateOfInsurance: { status: "missing", expiresAt: null },
    contract: { status: "none" },
    propertiesServed: [],
    contact: { name: input.contactName, email: input.email, phone: input.phone },
    address: input.address,
    totalSpend: 0,
    spendLast30Days: 0,
    createdAt: ts,
  };
  vendorsStore.setState((vs) => [...vs, vendor]);
  vendorRequestsStore.setState((rs) => [
    {
      id: `VR-${300 + rs.length}`,
      type: "new-vendor",
      vendorId: id,
      requestedBy: actor,
      requestedAt: ts,
      changes: [
        { field: "Name", current: "—", requested: input.name },
        { field: "Net terms", current: "—", requested: input.netTerms },
        { field: "Bank name", current: "—", requested: input.bankName },
        { field: "Account number", current: "—", requested: `••••${input.account.slice(-4)}` },
        { field: "W-9", current: "—", requested: input.w9Uploaded ? "On file" : "Missing" },
      ],
      microDepositVerified: false,
      callbackRecorded: false,
      status: "pending",
    },
    ...rs,
  ]);
  return vendor;
}

/** Saving new bank details sends the vendor to Vendors for Approval and flags its open bills. */
export function requestBankChange(vendorId: string, actor: string, bank: { bankName: string; routing: string; account: string }) {
  const v = vendorsStore.getState().find((x) => x.id === vendorId);
  if (!v) return;
  vendorRequestsStore.setState((rs) => [
    {
      id: `VR-${300 + rs.length}`,
      type: "bank-details-changed",
      vendorId,
      requestedBy: actor,
      requestedAt: actionTimestamp(),
      changes: [
        { field: "Bank name", current: v.bank.bankName, requested: bank.bankName },
        { field: "Routing number", current: `•••••${v.bank.routingLast4}`, requested: `•••••${bank.routing.slice(-4)}` },
        { field: "Account number", current: `••••${v.bank.accountLast4}`, requested: `••••${bank.account.slice(-4)}` },
      ],
      microDepositVerified: false,
      callbackRecorded: false,
      status: "pending",
      requestedBank: { bankName: bank.bankName, routingLast4: bank.routing.slice(-4), accountLast4: bank.account.slice(-4) },
    },
    ...rs.filter((r) => !(r.vendorId === vendorId && r.status === "pending" && r.type === "bank-details-changed")),
  ]);
  setVendorBillFlag(vendorId, true);
}

const OPEN = new Set(["draft", "needs-approval", "scheduled", "sent-back", "failed"]);

function setVendorBillFlag(vendorId: string, on: boolean) {
  billsStore.setState((bills) =>
    bills.map((b) => {
      if (b.vendorId !== vendorId || !OPEN.has(b.status)) return b;
      const has = b.flags.includes("bank-details-changed");
      if (on && !has) return { ...b, flags: [...b.flags, "bank-details-changed"] };
      if (!on && has) return { ...b, flags: b.flags.filter((f) => f !== "bank-details-changed") };
      return b;
    })
  );
}

export function setRequestChecks(id: string, patch: Partial<Pick<VendorRequest, "microDepositVerified" | "callbackRecorded">>) {
  vendorRequestsStore.setState((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));
}

export function approveVendorRequest(id: string, actor: string) {
  const req = vendorRequestsStore.getState().find((r) => r.id === id);
  if (!req) return;
  const ts = actionTimestamp();
  vendorRequestsStore.setState((rs) => rs.map((r) => (r.id === id ? { ...r, status: "approved" } : r)));
  vendorsStore.setState((vs) =>
    vs.map((v) => {
      if (v.id !== req.vendorId) return v;
      if (req.type === "new-vendor") {
        addSageVendor(v.id, v.name);
        return { ...v, status: "active" };
      }
      if (req.requestedBank) {
        return {
          ...v,
          bank: { ...req.requestedBank, verifiedAt: ts, lastChangedAt: ts },
          bankHistory: [{ at: ts, bankName: req.requestedBank.bankName, accountLast4: req.requestedBank.accountLast4, changedBy: actor }, ...v.bankHistory],
        };
      }
      return v;
    })
  );
  setVendorBillFlag(req.vendorId, false);
}

export function rejectVendorRequest(id: string, actor: string, note: string) {
  const req = vendorRequestsStore.getState().find((r) => r.id === id);
  if (!req) return;
  vendorRequestsStore.setState((rs) => rs.map((r) => (r.id === id ? { ...r, status: "rejected", decisionNote: note } : r)));
  if (req.type === "new-vendor") vendorsStore.setState((vs) => vs.map((v) => (v.id === req.vendorId ? { ...v, status: "inactive" } : v)));
  setVendorBillFlag(req.vendorId, false);
  void actor;
}

// --- Recurring, workflows, connections, users ----------------------------

export function saveRecurring(rec: RecurringBill) {
  recurringStore.setState((rs) => (rs.some((r) => r.id === rec.id) ? rs.map((r) => (r.id === rec.id ? rec : r)) : [rec, ...rs]));
}

export function setRecurringActive(id: string, active: boolean) {
  recurringStore.setState((rs) => rs.map((r) => (r.id === id ? { ...r, active } : r)));
}

export function saveRule(rule: WorkflowRule) {
  rulesStore.setState((rs) => (rs.some((r) => r.id === rule.id) ? rs.map((r) => (r.id === rule.id ? rule : r)) : [...rs, rule]));
}

export function setRuleActive(id: string, active: boolean) {
  rulesStore.setState((rs) => rs.map((r) => (r.id === id ? { ...r, active } : r)));
}

export function syncConnectionNow(id: string) {
  connectionsStore.setState((cs) =>
    cs.map((c) => {
      if (c.id !== id) return c;
      const at = actionTimestamp();
      const records = Math.max(20, Math.round((c.runs[0]?.records ?? 200) * 0.9));
      return {
        ...c,
        lastSyncAt: at,
        lastSuccessfulSyncAt: at,
        recordsToday: c.recordsToday + records,
        status: c.status === "degraded" ? "connected" : c.status,
        statusNote: undefined,
        runs: [{ id: `run-${id}-${c.runs.length + 1}`, at, records, durationSec: 11, result: "success" as const }, ...c.runs].slice(0, 20),
      };
    })
  );
}

export function inviteUser(input: Pick<User, "name" | "email" | "role" | "scope" | "approvalLimit" | "title">): User {
  const user: User = { ...input, id: `u-${Date.now().toString(36)}`, lastActiveAt: actionTimestamp(), status: "invited" };
  usersStore.setState((us) => [...us, user]);
  return user;
}

export function setUserStatus(id: string, status: User["status"]) {
  usersStore.setState((us) => us.map((u) => (u.id === id ? { ...u, status } : u)));
}

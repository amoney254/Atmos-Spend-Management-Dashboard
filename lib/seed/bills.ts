import type {
  Allocation,
  ApprovalStep,
  Bill,
  BillStatus,
  Department,
  DraftField,
  HistoryEntry,
  LedgerStatus,
  LineItem,
  MissingItem,
  NetTerms,
  PaymentMethod,
  Property,
  PropertyCode,
  ReceivedVia,
  Vendor,
} from "@/lib/types";
import { addDays, diffDays, type ISODate } from "@/lib/dates";
import { achArrivalDate, addBusinessDays, defaultPayDate, nextBusinessDay, subtractBusinessDays } from "@/lib/logic/business-days";
import { computeFlexPay, termOf } from "@/lib/logic/flexpay";
import { allocate } from "@/lib/logic/allocation";
import { resolveApprovalChain } from "@/lib/logic/approvals";
import { fromCents, toCents } from "@/lib/logic/money";
import { largestRemainder } from "@/lib/logic/allocation";
import { mulberry32, pick, range, rangeInt } from "./rng";
import { PROPERTIES } from "./properties";
import { BASE_VENDORS, historicalSpend } from "./vendors";
import { USERS } from "./users";
import { WORKFLOW_RULES } from "./workflow-rules";
import { routedAccountShortLabel } from "@/lib/logic/routing";
import { SEED_NOW, TODAY } from "./now";
import { postingPeriodFor } from "./sage";
import { reserveFundingAmount } from "./revenue";
import { FLEXPAY_SUB_LIMITS } from "@/lib/config/credit";
import { PLAN_DEPARTMENTS, plannedSpend } from "./budget-plan";

// ~320 bills with invoice dates Aug 1 – Oct 19, 2026. The ten named bills
// (B-1001…B-1010) plus B-0871 and B-0904 are built exactly as specified;
// the rest are generated deterministically around them.

const rng = mulberry32(20261019);

const PROPERTY_BY_CODE = new Map(PROPERTIES.map((p) => [p.code, p]));
const VENDOR_BY_NAME = new Map(BASE_VENDORS.map((v) => [v.name, v]));
function vendorNamed(name: string): Vendor {
  const v = VENDOR_BY_NAME.get(name);
  if (!v) throw new Error(`Unknown vendor ${name}`);
  return v;
}

export const TERM_DAYS: Record<NetTerms, number> = { "Due on receipt": 0, "Net 7": 7, "Net 10": 10, "Net 15": 15, "Net 30": 30, "Net 45": 45, "Net 60": 60 };

const DEPT_OF_GL: Record<string, Department> = {
  "5110": "fnb", "5120": "fnb", "5130": "fnb", "5140": "fnb",
  "5220": "rooms", "5230": "rooms", "5240": "rooms", "5250": "rooms",
  "6110": "ag", "6120": "ag", "6130": "ag", "6140": "ag",
  "6210": "sm", "6230": "sm",
  "6310": "utilities", "6320": "utilities", "6330": "utilities", "6340": "utilities",
  "6410": "its", "6420": "its",
  "6510": "pom", "6520": "pom", "6530": "pom", "6540": "pom",
  "7110": "nonop", "7120": "nonop",
  "1610": "capex", "1620": "capex",
};

export function departmentOfGl(gl: string): Department {
  return DEPT_OF_GL[gl] ?? "ag";
}

/** Which GL a vendor's bills code to, from what the vendor sells. */
export function glForVendor(v: Vendor): string {
  const n = v.name.toLowerCase();
  switch (v.category) {
    case "fnb":
      if (/wine|spirit|beverage|coffee|ice|distributing|brew/.test(n)) return "5120";
      if (/steelite|libbey|tabletop/.test(n)) return "5130";
      if (/hood|grease/.test(n)) return "5140";
      return "5110";
    case "rooms":
      if (/amenit|guest supply/.test(n)) return "5220";
      if (/linen|laundry|textile/.test(n)) return "5230";
      if (/ecolab|diversey|uline|chemical|supply/.test(n)) return "5240";
      return "5250";
    case "ag":
      if (/cintas|aramark|unifirst|uniform/.test(n)) return "6120";
      if (/staples|odp|office|shredding/.test(n)) return "6130";
      if (/brinks/.test(n)) return "6140";
      return "6110";
    case "sm":
      return /print|sign|keycard/.test(n) ? "6230" : "6210";
    case "utilities":
      if (/gas/.test(n) && !/power and gas/.test(n)) return "6320";
      if (/water/.test(n)) return "6330";
      if (/waste/.test(n)) return "6340";
      return "6310";
    case "its":
      return /software|keyless/.test(n) ? "6420" : "6410";
    case "pom":
      if (/elevator/.test(n)) return "6530";
      if (/hvac|carrier|trane|mechanical/.test(n)) return "6540";
      if (/landscap|grounds/.test(n)) return "6520";
      return "6510";
    case "nonop":
      return /insurance|chubb/.test(n) ? "7110" : "7120";
    case "capex":
      return /contractor|window/.test(n) ? "1620" : "1610";
  }
}


const LINE_TEMPLATES: Record<string, [string, string][]> = {
  "5110": [["Produce", "case"], ["Dairy and eggs", "case"], ["Proteins (beef, poultry, seafood)", "case"], ["Dry goods and bakery", "case"], ["Frozen goods", "case"], ["Fuel surcharge", "ea"]],
  "5120": [["Wine", "case"], ["Spirits", "case"], ["Beer and cider", "keg"], ["Beverage non-alcoholic", "case"]],
  "5130": [["Glassware", "dozen"], ["Flatware", "dozen"], ["China", "dozen"]],
  "5140": [["Kitchen hood cleaning", "service"], ["Grease trap service", "service"]],
  "5220": [["Shampoo 30 ml", "case"], ["Conditioner 30 ml", "case"], ["Body wash 30 ml", "case"], ["Soap bars", "case"], ["Dental kits", "case"]],
  "5230": [["Linen service", "lb"], ["Bath towels", "dozen"], ["Bed linen rental", "set"]],
  "5240": [["Floor care chemicals", "case"], ["Laundry detergent", "drum"], ["Dispenser service", "ea"]],
  "5250": [["Contract housekeeping", "hour"], ["Turndown service", "hour"]],
  "6110": [["Professional services", "hour"]],
  "6120": [["Uniform rental", "week"], ["Garment replacement", "ea"]],
  "6130": [["Office supplies", "order"], ["Printer toner", "ea"]],
  "6140": [["Cash handling service", "pickup"]],
  "6210": [["Digital advertising", "month"], ["Search campaign", "month"]],
  "6230": [["Printed collateral", "lot"], ["Key card sleeves", "box"]],
  "6310": [["Electricity usage", "kWh"], ["Demand charge", "kW"], ["Delivery charge", "ea"]],
  "6320": [["Natural gas usage", "therm"], ["Delivery charge", "ea"]],
  "6330": [["Water usage", "kgal"], ["Sewer charge", "kgal"]],
  "6340": [["Waste hauling", "pull"], ["Recycling", "pull"]],
  "6410": [["Guest internet circuit", "month"], ["Managed Wi-Fi", "month"]],
  "6420": [["Software subscription", "month"]],
  "6510": [["Repair labor", "hour"], ["Materials", "lot"]],
  "6520": [["Grounds maintenance", "visit"], ["Seasonal planting", "lot"]],
  "6530": [["Elevator maintenance contract", "month"]],
  "6540": [["HVAC preventive maintenance", "visit"], ["Parts", "lot"]],
  "7110": [["Property insurance premium installment", "ea"]],
  "7120": [["Property tax installment", "ea"]],
  "1610": [["FF&E purchase", "lot"], ["Freight and installation", "ea"]],
  "1620": [["Building improvement work", "phase"], ["Materials", "lot"]],
};

const GOODS_GL = new Set(["5110", "5120", "5130", "5220", "5230", "5240", "6120", "6130", "1610"]);

function roundTo(n: number, cents = true): number {
  return cents ? Math.round(n * 100) / 100 : Math.round(n);
}

function lineItemsFor(gl: string, total: number, r: () => number): LineItem[] {
  const tpl = LINE_TEMPLATES[gl] ?? [["Services", "ea"]];
  const count = Math.max(1, Math.min(tpl.length, rangeInt(r, 1, tpl.length)));
  const chosen = tpl.slice(0, count);
  const weights = chosen.map(([d]) => (d === "Fuel surcharge" || d === "Delivery charge" ? 0.08 : 0.5 + r()));
  const cents = largestRemainder(toCents(total), weights);
  return chosen.map(([description, unit], i) => {
    const amount = fromCents(cents[i]);
    const quantity = unit === "ea" || unit === "month" || unit === "phase" || unit === "lot" || unit === "order" ? 1 : unit === "kWh" ? rangeInt(r, 40_000, 180_000) : rangeInt(r, 4, 90);
    return { description, quantity, unit, unitPrice: roundTo(amount / quantity), amount };
  });
}

function trace(r: () => number): string {
  return `0210000${String(rangeInt(r, 10_000_000, 99_999_999))}`;
}

function at(date: ISODate, hh: number, mm: number): string {
  const offset = date >= "2026-11-01" && date < "2027-03-14" ? "-05:00" : "-04:00";
  return `${date}T${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:00${offset}`;
}

function dateBetween(r: () => number, start: ISODate, end: ISODate): ISODate {
  const span = Math.max(0, diffDays(start, end));
  return addDays(start, rangeInt(r, 0, span));
}

function gmFor(bill: Pick<Bill, "propertyCode" | "allocation">): string | null {
  if (bill.propertyCode) return PROPERTY_BY_CODE.get(bill.propertyCode)?.gmUserId ?? null;
  return null;
}


const RECEIVED_LABEL: Record<ReceivedVia, string> = { email: "Received by email", upload: "Uploaded", recurring: "Created from recurring invoice", "vendor-portal": "Received from vendor portal" };

type Draft = Omit<Bill, "approvals" | "history" | "payment"> & { method: PaymentMethod; payDate?: ISODate };

function buildPayment(d: Draft): Bill["payment"] {
  const payDate = d.payDate ?? defaultPayDate(d.dueDate, SEED_NOW);
  const term = termOf(d.method);
  return {
    method: d.method,
    payDate,
    vendorArrivalDate: achArrivalDate(payDate),
    flexpay: term ? computeFlexPay(d.total, term, payDate) : undefined,
  };
}

function chainFor(d: Draft & { payment: Bill["payment"] }, vendorIsNew: boolean) {
  return resolveApprovalChain(d, WORKFLOW_RULES, USERS, { gmUserIdFor: gmFor, vendorIsNew });
}

/** Builds approval steps where the first `approvedCount` are done. */
function stepsFor(chain: ReturnType<typeof chainFor>, approvedCount: number, startAt: ISODate, pendingFirst: boolean): ApprovalStep[] {
  let pendingSet = false;
  return chain.map((s, i) => {
    if (s.status === "skipped") return { userId: s.userId, role: s.role, status: "skipped", reason: "over_limit", at: at(startAt, 9, 0) };
    if (i < approvedCount) return { userId: s.userId, role: s.role, status: "approved", at: at(addBusinessDays(startAt, i), 9 + ((i * 3) % 8), 10 + ((i * 17) % 45)) };
    if (!pendingSet && pendingFirst) { pendingSet = true; return { userId: s.userId, role: s.role, status: "pending" }; }
    return { userId: s.userId, role: s.role, status: "waiting" };
  });
}

function baseHistory(d: Draft, vendorName: string): HistoryEntry[] {
  const h: HistoryEntry[] = [];
  const recvDate = d.receivedAt.slice(0, 10);
  if (d.threeWayMatch.po) h.push({ actor: d.threeWayMatch.po.raisedBy, action: `Raised ${d.threeWayMatch.po.number}`, timestamp: at(d.threeWayMatch.po.raisedAt, 8, 40), detail: `${vendorName} · ${fmtMoney(d.threeWayMatch.po.amount)}` });
  h.push({ actor: "system", action: RECEIVED_LABEL[d.receivedVia], timestamp: d.receivedAt, detail: d.attachments[0]?.fileName });
  h.push({ actor: "system", action: `Coded to GL ${d.glAccount}`, timestamp: at(recvDate, 10, 5), detail: d.allocation ? `Allocated across ${d.allocation.splits.length} properties` : undefined });
  if (d.threeWayMatch.po && d.threeWayMatch.receiving)
    h.push({ actor: "system", action: `Matched to ${d.threeWayMatch.po.number} and receiving log`, timestamp: at(recvDate, 10, 6), detail: `${d.threeWayMatch.receiving.received} of ${d.threeWayMatch.receiving.ordered} ${d.threeWayMatch.receiving.unit}s received` });
  return h;
}

function fmtMoney(v: number): string {
  return `$${new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v)}`;
}

const METHOD_LABEL: Record<PaymentMethod, string> = { ach: "ACH", flexpay30: "FlexPay 30", flexpay60: "FlexPay 60" };

function approvalHistory(steps: ApprovalStep[]): HistoryEntry[] {
  return steps
    .filter((s) => (s.status === "approved" || s.status === "skipped") && s.at)
    .map((s) => ({ actor: s.userId, action: s.status === "skipped" ? "Skipped, over limit" : "Approved", timestamp: s.at!, detail: s.role }));
}

function finishBill(d: Draft, opts: { status: BillStatus; approvedCount?: number; vendorIsNew: boolean; paymentStatus?: LedgerStatus; returnCode?: Bill["returnCode"]; extraHistory?: HistoryEntry[]; approvalsStart?: ISODate }): Bill {
  const payment = buildPayment(d);
  const vendor = d.vendorId ? BASE_VENDORS.find((v) => v.id === d.vendorId) : undefined;
  const chain = chainFor({ ...d, payment }, opts.vendorIsNew);
  const startAt = opts.approvalsStart ?? nextBusinessDay(addDays(d.receivedAt.slice(0, 10), 1));
  let approvals: ApprovalStep[];
  if (opts.status === "needs-approval") approvals = stepsFor(chain, opts.approvedCount ?? 0, startAt, true);
  else if (opts.status === "draft" || opts.status === "sent-back") approvals = stepsFor(chain, 0, startAt, false);
  else approvals = stepsFor(chain, chain.length, startAt, false);

  const history = [...baseHistory(d, vendor?.name ?? "Unknown vendor"), ...approvalHistory(approvals), ...(opts.extraHistory ?? [])];
  if (["scheduled", "processing", "paid", "failed"].includes(opts.status)) {
    const last = approvals[approvals.length - 1]?.at ?? d.receivedAt;
    history.push({ actor: "system", action: `Scheduled ${METHOD_LABEL[payment.method]} for ${shortDate(payment.payDate)}`, timestamp: last, detail: payment.flexpay ? `Fee ${fmtMoney(payment.flexpay.fee)} · repay ${shortDate(payment.flexpay.repayDate)}` : `From ${routedAccountShortLabel(d)}` });
  }
  if (opts.status === "processing" || opts.status === "paid" || opts.status === "failed") {
    payment.traceNumber = trace(rng);
    history.push({ actor: "system", action: payment.flexpay ? "ΛTMOS paid the vendor by ACH" : "ACH payment sent", timestamp: at(payment.payDate, 14, 30), detail: `Trace ${payment.traceNumber}` });
  }
  if (opts.status === "paid") {
    payment.settledDate = payment.vendorArrivalDate;
    history.push({ actor: "system", action: "Payment settled", timestamp: at(payment.vendorArrivalDate, 11, 0) });
  }
  history.sort((a, b) => b.timestamp.localeCompare(a.timestamp));

  return {
    ...d,
    payment,
    approvals,
    history,
    status: opts.status,
    paymentStatus: opts.paymentStatus ?? (opts.status === "paid" ? "settled" : opts.status === "scheduled" ? "scheduled" : undefined),
    returnCode: opts.returnCode,
  };
}

function shortDate(iso: ISODate): string {
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
}

function allocationFor(total: number, rule: "occupied-room-nights" | "headcount" | "rooms" | "equal"): Allocation {
  return { rule, splits: allocate(total, rule, PROPERTIES) };
}

function periodOf(date: ISODate): string {
  return date.slice(0, 7);
}

function missingFor(d: Pick<Draft, "glAccount" | "poNumber" | "threeWayMatch" | "total">, vendor: Vendor | undefined, open: boolean): MissingItem[] {
  if (!open || !vendor) return [];
  const m: MissingItem[] = [];
  if (GOODS_GL.has(d.glAccount) && d.total > 2_500 && !d.poNumber) m.push("missing-po");
  if (vendor.w9 !== "on-file") m.push("missing-w9");
  if (d.threeWayMatch.po && !d.threeWayMatch.receiving && GOODS_GL.has(d.glAccount)) m.push("missing-receipt-of-goods");
  if (vendor.certificateOfInsurance.status !== "on-file" && ["pom", "capex", "rooms"].includes(vendor.category)) m.push("missing-coi");
  return m;
}

// ---------------------------------------------------------------------------
// Named bills

const sysco = vendorNamed("Sysco");
const coastal = vendorNamed("Coastal Linen Co.");
const ecolab = vendorNamed("Ecolab");
const otis = vendorNamed("Otis Elevator");
const cpl = vendorNamed("City Power and Light");
const cintas = vendorNamed("Cintas");
const greenline = vendorNamed("Greenline Grounds");
const metro = vendorNamed("Metro Fiber");
const usfoods = vendorNamed("US Foods");
const lather = vendorNamed("Lather and Co. Amenities");
const chefs = vendorNamed("Chef's Warehouse");

const B1001_LINES: LineItem[] = [
  { description: "Produce", quantity: 62, unit: "case", unitPrice: 55.0, amount: 3_410.0 },
  { description: "Dairy and eggs", quantity: 48, unit: "case", unitPrice: 45.77, amount: 2_196.8 },
  { description: "Proteins (beef, poultry, seafood)", quantity: 71, unit: "case", unitPrice: 111.87, amount: 7_942.6 },
  { description: "Dry goods and bakery", quantity: 39, unit: "case", unitPrice: 53.49, amount: 2_086.0 },
  { description: "Beverage non-alcoholic", quantity: 22, unit: "case", unitPrice: 39.27, amount: 864.0 },
  { description: "Fuel surcharge", quantity: 1, unit: "ea", unitPrice: 281.0, amount: 281.0 },
];

const COASTAL_LINES: LineItem[] = [
  { description: "Linen service", quantity: 11_200, unit: "lb", unitPrice: 0.62, amount: 6_944.0 },
  { description: "Bath towels", quantity: 96, unit: "dozen", unitPrice: 25.71, amount: 2_468.0 },
];

function named(partial: Omit<Draft, "status" | "subtotal" | "tax" | "period" | "flags" | "missingItems" | "notes" | "attachments" | "createdBy" | "netTerms" | "description"> & Partial<Pick<Draft, "flags" | "missingItems" | "notes" | "createdBy" | "netTerms" | "description" | "tax">>): Draft {
  const vendor = BASE_VENDORS.find((v) => v.id === partial.vendorId);
  const subtotal = fromCents(partial.lineItems.reduce((s, l) => s + toCents(l.amount), 0));
  return {
    status: "draft",
    flags: [],
    missingItems: [],
    notes: [],
    createdBy: "u-jordan",
    netTerms: vendor?.netTerms ?? "Net 30",
    description: partial.lineItems[0]?.description ?? "",
    tax: 0,
    ...partial,
    subtotal,
    period: periodOf(partial.invoiceDate),
    attachments: [{ fileName: `${(vendor?.name ?? "bill").replace(/[^A-Za-z0-9]+/g, "-")}-${partial.invoiceNumber}.pdf`, pages: Math.max(1, Math.ceil(partial.lineItems.length / 4)) }],
  };
}

function singleLine(description: string, unit: string, amount: number, quantity = 1): LineItem[] {
  return [{ description, quantity, unit, unitPrice: roundTo(amount / quantity), amount }];
}

const namedBills: Bill[] = [];

namedBills.push(
  finishBill(
    named({
      id: "B-1001",
      vendorId: sysco.id,
      invoiceNumber: "INV-88213",
      poNumber: "PO-3317",
      propertyCode: "NYC-MID",
      outletId: "NYC-MID-1",
      department: "fnb",
      glAccount: "5110",
      lineItems: B1001_LINES,
      total: 16_780.4,
      receivedVia: "email",
      receivedAt: at("2026-10-18", 7, 42),
      invoiceDate: "2026-10-18",
      dueDate: "2026-10-28",
      netTerms: "Net 10",
      method: "ach",
      payDate: "2026-10-26",
      threeWayMatch: { po: { number: "PO-3317", raisedBy: "u-ortiz", raisedAt: "2026-10-14", amount: 16_780.4 }, receiving: { date: "2026-10-18", received: 242, ordered: 242, unit: "case" }, invoiceTotal: 16_780.4 },
      createdBy: "u-ortiz",
      description: "Weekly food delivery · Lobby Kitchen",
    }),
    { status: "needs-approval", approvedCount: 1, vendorIsNew: false, approvalsStart: "2026-10-19" }
  )
);
// Dana's approval time is specified exactly.
namedBills[0].approvals[0].at = "2026-10-19T09:12:00-04:00";
namedBills[0].history = namedBills[0].history.map((h) => (h.actor === "u-dana" ? { ...h, timestamp: "2026-10-19T09:12:00-04:00" } : h)).sort((a, b) => b.timestamp.localeCompare(a.timestamp));

const b0871 = finishBill(
  named({
    id: "B-0871",
    vendorId: coastal.id,
    invoiceNumber: "CL-20877",
    propertyCode: "BOS-HBR",
    department: "rooms",
    glAccount: "5230",
    lineItems: COASTAL_LINES,
    total: 9_412.0,
    receivedVia: "email",
    receivedAt: at("2026-09-15", 8, 12),
    invoiceDate: "2026-09-15",
    dueDate: "2026-09-30",
    netTerms: "Net 15",
    method: "ach",
    payDate: "2026-09-28",
    threeWayMatch: { po: null, receiving: null, invoiceTotal: 9_412.0 },
    description: "Linen service · September",
  }),
  { status: "paid", vendorIsNew: false, approvalsStart: "2026-09-16" }
);
b0871.payment.vendorArrivalDate = "2026-09-30";
b0871.payment.settledDate = "2026-10-02";
namedBills.push(b0871);

namedBills.push(
  finishBill(
    named({
      id: "B-1002",
      vendorId: coastal.id,
      invoiceNumber: "CL-20931",
      propertyCode: "BOS-HBR",
      department: "rooms",
      glAccount: "5230",
      lineItems: COASTAL_LINES.map((l) => ({ ...l })),
      total: 9_412.0,
      receivedVia: "email",
      receivedAt: at("2026-10-08", 8, 5),
      invoiceDate: "2026-10-08",
      dueDate: "2026-10-23",
      netTerms: "Net 15",
      method: "ach",
      threeWayMatch: { po: null, receiving: null, invoiceTotal: 9_412.0 },
      flags: ["possible-duplicate"],
      duplicateOf: "B-0871",
      description: "Linen service · October",
    }),
    { status: "needs-approval", approvedCount: 0, vendorIsNew: false }
  )
);

const ecolabDraft = named({
  id: "B-1003",
  vendorId: ecolab.id,
  invoiceNumber: "7741-0098",
  allocation: allocationFor(22_316.75, "occupied-room-nights"),
  department: "rooms",
  glAccount: "5240",
  lineItems: [
    { description: "Floor care chemicals", quantity: 186, unit: "case", unitPrice: 48.12, amount: 8_950.32 },
    { description: "Laundry detergent", quantity: 64, unit: "drum", unitPrice: 151.74, amount: 9_711.36 },
    { description: "Dispenser service", quantity: 1, unit: "ea", unitPrice: 3_655.07, amount: 3_655.07 },
  ],
  total: 22_316.75,
  receivedVia: "vendor-portal",
  receivedAt: at("2026-09-30", 13, 20),
  invoiceDate: "2026-09-30",
  dueDate: "2026-10-30",
  netTerms: "Net 30",
  method: "ach",
  threeWayMatch: { po: { number: "PO-3290", raisedBy: "u-priya", raisedAt: "2026-09-22", amount: 22_316.75 }, receiving: { date: "2026-09-29", received: 250, ordered: 250, unit: "case" }, invoiceTotal: 22_316.75 },
  createdBy: "u-priya",
  description: "Chemicals and dispenser service · portfolio",
});
namedBills.push(finishBill(ecolabDraft, { status: "needs-approval", approvedCount: 1, vendorIsNew: false, approvalsStart: "2026-10-14" }));

namedBills.push(
  finishBill(
    named({
      id: "B-1004",
      vendorId: otis.id,
      invoiceNumber: "OT-55102",
      poNumber: "PO-3301",
      propertyCode: "NYC-MID",
      department: "capex",
      glAccount: "1620",
      lineItems: [
        { description: "Elevator modernization, phase 1 (cars 1–2)", quantity: 1, unit: "phase", unitPrice: 196_400.0, amount: 196_400.0 },
        { description: "Controls and machine room equipment", quantity: 1, unit: "lot", unitPrice: 17_600.0, amount: 17_600.0 },
      ],
      total: 214_000.0,
      receivedVia: "upload",
      receivedAt: at("2026-10-17", 11, 4),
      invoiceDate: "2026-10-17",
      dueDate: "2026-11-16",
      netTerms: "Net 30",
      method: "flexpay60",
      payDate: "2026-11-16",
      threeWayMatch: { po: { number: "PO-3301", raisedBy: "u-dana", raisedAt: "2026-08-24", amount: 214_000.0 }, receiving: null, invoiceTotal: 214_000.0 },
      workWindow: { start: "2026-11-16", end: "2026-12-18" },
      createdBy: "u-priya",
      description: "Elevator modernization, phase 1",
    }),
    { status: "needs-approval", approvedCount: 1, vendorIsNew: false, approvalsStart: "2026-10-18" }
  )
);

namedBills.push(
  finishBill(
    named({
      id: "B-1005",
      vendorId: cpl.id,
      invoiceNumber: "CPL-77120",
      propertyCode: "NYC-MID",
      department: "utilities",
      glAccount: "6310",
      lineItems: [
        { description: "Electricity usage", quantity: 162_480, unit: "kWh", unitPrice: 0.19, amount: 30_871.2 },
        { description: "Demand charge", quantity: 410, unit: "kW", unitPrice: 16.4, amount: 6_724.0 },
        { description: "Delivery charge", quantity: 1, unit: "ea", unitPrice: 1_308.92, amount: 1_308.92 },
      ],
      total: 38_904.12,
      receivedVia: "email",
      receivedAt: at("2026-10-11", 6, 15),
      invoiceDate: "2026-10-11",
      dueDate: "2026-10-26",
      netTerms: "Net 15",
      method: "ach",
      payDate: "2026-10-22",
      threeWayMatch: { po: null, receiving: null, invoiceTotal: 38_904.12 },
      servicePeriod: { start: "2026-09-08", end: "2026-10-07" },
      description: "Electricity · Sep 8 – Oct 7",
    }),
    { status: "scheduled", vendorIsNew: false }
  )
);

namedBills.push(
  finishBill(
    named({
      id: "B-1006",
      vendorId: cintas.id,
      invoiceNumber: "CN-401188",
      allocation: allocationFor(6_180.3, "headcount"),
      department: "ag",
      glAccount: "6120",
      lineItems: [
        { description: "Uniform rental", quantity: 4, unit: "week", unitPrice: 1_380.08, amount: 5_520.3 },
        { description: "Garment replacement", quantity: 22, unit: "ea", unitPrice: 30.0, amount: 660.0 },
      ],
      total: 6_180.3,
      receivedVia: "email",
      receivedAt: at("2026-10-04", 9, 30),
      invoiceDate: "2026-10-04",
      dueDate: "2026-11-03",
      netTerms: "Net 30",
      method: "ach",
      payDate: "2026-10-30",
      threeWayMatch: { po: null, receiving: null, invoiceTotal: 6_180.3 },
      description: "Uniform program · September",
    }),
    { status: "scheduled", vendorIsNew: false }
  )
);

namedBills.push(
  finishBill(
    named({
      id: "B-1007",
      vendorId: greenline.id,
      invoiceNumber: "GG-2210",
      propertyCode: "MIA-RBY",
      department: "pom",
      glAccount: "6520",
      lineItems: [
        { description: "Grounds maintenance", quantity: 4, unit: "visit", unitPrice: 812.5, amount: 3_250.0 },
        { description: "Seasonal planting", quantity: 1, unit: "lot", unitPrice: 1_000.0, amount: 1_000.0 },
      ],
      total: 4_250.0,
      receivedVia: "email",
      receivedAt: at("2026-10-03", 10, 41),
      invoiceDate: "2026-10-03",
      dueDate: "2026-11-02",
      netTerms: "Net 30",
      method: "ach",
      threeWayMatch: { po: null, receiving: null, invoiceTotal: 4_250.0 },
      missingItems: ["missing-w9"],
      workWindow: { start: "2026-10-05", end: "2026-10-30" },
      description: "Grounds maintenance · October",
    }),
    { status: "needs-approval", approvedCount: 0, vendorIsNew: false }
  )
);

namedBills.push(
  finishBill(
    named({
      id: "B-1008",
      vendorId: metro.id,
      invoiceNumber: "MF-90314",
      propertyCode: "ORD-APT",
      department: "its",
      glAccount: "6410",
      lineItems: singleLine("Guest internet circuit · November", "month", 3_860.0),
      total: 3_860.0,
      receivedVia: "email",
      receivedAt: at("2026-10-06", 8, 2),
      invoiceDate: "2026-10-06",
      dueDate: "2026-11-05",
      netTerms: "Net 30",
      method: "ach",
      threeWayMatch: { po: null, receiving: null, invoiceTotal: 3_860.0 },
      missingItems: ["missing-po"],
      description: "Guest internet · November",
    }),
    { status: "needs-approval", approvedCount: 0, vendorIsNew: false }
  )
);

namedBills.push(
  finishBill(
    named({
      id: "B-1009",
      vendorId: usfoods.id,
      invoiceNumber: "UF-552190",
      poNumber: "PO-3322",
      propertyCode: "MIA-RBY",
      outletId: "MIA-RBY-1",
      department: "fnb",
      glAccount: "5110",
      lineItems: [
        { description: "Proteins (beef, poultry, seafood)", quantity: 58, unit: "case", unitPrice: 104.1, amount: 6_037.8 },
        { description: "Produce", quantity: 44, unit: "case", unitPrice: 52.4, amount: 2_305.6 },
        { description: "Dairy and eggs", quantity: 36, unit: "case", unitPrice: 44.15, amount: 1_589.4 },
        { description: "Dry goods and bakery", quantity: 23, unit: "case", unitPrice: 51.06, amount: 1_174.38 },
        { description: "Fuel surcharge", quantity: 1, unit: "ea", unitPrice: 137.0, amount: 137.0 },
      ],
      total: 11_244.18,
      receivedVia: "email",
      receivedAt: at("2026-10-14", 7, 55),
      invoiceDate: "2026-10-14",
      dueDate: "2026-10-29",
      netTerms: "Net 15",
      method: "flexpay30",
      payDate: "2026-10-27",
      threeWayMatch: { po: { number: "PO-3322", raisedBy: "u-luis", raisedAt: "2026-10-09", amount: 11_244.18 }, receiving: { date: "2026-10-14", received: 161, ordered: 161, unit: "case" }, invoiceTotal: 11_244.18 },
      description: "Food delivery · Bay Terrace",
    }),
    { status: "needs-approval", approvedCount: 1, vendorIsNew: false, approvalsStart: "2026-10-16" }
  )
);

namedBills.push(
  finishBill(
    named({
      id: "B-1010",
      vendorId: lather.id,
      invoiceNumber: "LA-7781",
      poNumber: "PO-3309",
      propertyCode: "SFO-UNS",
      department: "rooms",
      glAccount: "5220",
      lineItems: [
        { description: "Shampoo 30 ml", quantity: 40, unit: "case", unitPrice: 62.5, amount: 2_500.0 },
        { description: "Conditioner 30 ml", quantity: 36, unit: "case", unitPrice: 62.5, amount: 2_250.0 },
        { description: "Body wash 30 ml", quantity: 36, unit: "case", unitPrice: 62.5, amount: 2_250.0 },
        { description: "Dental kits", quantity: 12, unit: "case", unitPrice: 77.97, amount: 935.6 },
      ],
      total: 7_935.6,
      receivedVia: "vendor-portal",
      receivedAt: at("2026-10-10", 12, 18),
      invoiceDate: "2026-10-10",
      dueDate: "2026-11-09",
      netTerms: "Net 30",
      method: "ach",
      threeWayMatch: { po: { number: "PO-3309", raisedBy: "u-hannah", raisedAt: "2026-10-01", amount: 7_935.6 }, receiving: { date: "2026-10-09", received: 124, ordered: 124, unit: "case" }, invoiceTotal: 7_935.6 },
      flags: ["bank-details-changed"],
      description: "Guest amenities · Q4 order",
    }),
    { status: "needs-approval", approvedCount: 0, vendorIsNew: false }
  )
);

// FlexPay 30 at Resort Bay: vendor paid Sep 14, repaid Oct 14 from Operating · MIA-RBY.
const b0904 = finishBill(
  named({
    id: "B-0904",
    vendorId: chefs.id,
    invoiceNumber: "CW-118204",
    poNumber: "PO-3188",
    propertyCode: "MIA-RBY",
    outletId: "MIA-RBY-3",
    department: "fnb",
    glAccount: "5110",
    lineItems: [
      { description: "Proteins (beef, poultry, seafood)", quantity: 88, unit: "case", unitPrice: 132.4, amount: 11_651.2 },
      { description: "Specialty produce", quantity: 61, unit: "case", unitPrice: 64.2, amount: 3_916.2 },
      { description: "Dry goods and bakery", quantity: 47, unit: "case", unitPrice: 60.71, amount: 2_853.26 },
    ],
    total: 18_420.66,
    receivedVia: "email",
    receivedAt: at("2026-09-04", 9, 10),
    invoiceDate: "2026-09-04",
    dueDate: "2026-09-14",
    netTerms: "Net 10",
    method: "flexpay30",
    payDate: "2026-09-14",
    threeWayMatch: { po: { number: "PO-3188", raisedBy: "u-luis", raisedAt: "2026-08-31", amount: 18_420.66 }, receiving: { date: "2026-09-04", received: 196, ordered: 196, unit: "case" }, invoiceTotal: 18_420.66 },
    description: "Banquet food order · Banquets",
  }),
  { status: "paid", vendorIsNew: false, approvalsStart: "2026-09-08" }
);
namedBills.push(b0904);

/** Bills whose FlexPay repayment is overdue. None: every repayment due so far settled. */
export const OVERDUE_FLEXPAY_BILL_IDS: string[] = [];

// ---------------------------------------------------------------------------
// Generated bills

// Invoices follow each property's budget plan (lib/seed/budget-plan.ts,
// design/NUMBERS.md): the invoice share of every department's spend, day by
// day from Aug 1. Utilities bill monthly from the hotel's own city utility;
// food distributors deliver weekly; other vendors bill as spend accrues.
// Status follows the dates: paid once the pay date has passed, processing on
// the days around today, scheduled after that, and a queue of recent invoices
// still waiting on approval.

const DETAIL_START: ISODate = "2026-08-01";
const billableVendors = BASE_VENDORS.filter((v) => v.status === "active");

/** The electric and gas utility for each hotel's city (one per city). */
export const CITY_UTILITY: Record<PropertyCode, string> = {
  "NYC-MID": "City Power and Light",
  "BOS-HBR": "Bay State Electric",
  "CHS-KNG": "Lowcountry Power",
  "MIA-RBY": "Biscayne Electric",
  "NSH-GUL": "Cumberland Electric Service",
  "ORD-APT": "Lakefront Energy",
  "AUS-CON": "Capital City Utilities",
  "DEN-LDO": "Front Range Power",
  "SFO-UNS": "Golden Gate Power and Gas",
  "LAX-DTN": "Southland Edison",
  "SAN-GAS": "Harborline Energy",
  "SEA-PKE": "Puget Light and Power",
};
const WASTE: Partial<Record<PropertyCode, string>> = { "NYC-MID": "Gotham Waste Services" };
const WATER: Partial<Record<PropertyCode, string>> = { "MIA-RBY": "Atlantic Water Authority" };
const DISTRIBUTORS = ["Sysco", "US Foods", "Gordon Food Service"];

/** Per-invoice amount range by department for vendors billing as spend accrues. */
const ACCRUAL_RANGE: Partial<Record<Department, [number, number]>> = {
  fnb: [1_900, 13_500],
  rooms: [1_500, 15_000],
  pom: [1_200, 15_000],
  ag: [1_000, 10_500],
  sm: [1_100, 12_000],
  its: [950, 9_000],
  nonop: [3_500, 18_000],
};

type Plan = { status: BillStatus; amandaCurrent?: boolean; overdue?: boolean; paymentStatus?: LedgerStatus; returnCode?: Bill["returnCode"]; vendorNew?: boolean };
type Gen = { vendor: Vendor; property: Property | null; invoiceDate: ISODate; amount: number };

const vendorsFor = (code: PropertyCode, dept: Department) => billableVendors.filter((v) => v.category === dept && v.propertiesServed.includes(code) && !DISTRIBUTORS.includes(v.name) && v.name !== "Metro Gas Company" && !Object.values(CITY_UTILITY).includes(v.name) && !Object.values(WASTE).includes(v.name) && !Object.values(WATER).includes(v.name));
const weekday = (d: ISODate) => new Date(`${d}T12:00:00Z`).getUTCDay();
const toBusinessDay = (d: ISODate) => (weekday(d) === 0 || weekday(d) === 6 ? nextBusinessDay(d) : d);

function generateInvoices(): Gen[] {
  const out: Gen[] = [];
  const r = rng;
  for (const p of PROPERTIES) {
    const owed = new Map<Department, number>();
    // Food distributors: a primary and a secondary, delivering weekly.
    const dist = PROPERTIES.indexOf(p) % 3;
    const primary = vendorNamed(DISTRIBUTORS[dist === 2 ? 0 : dist]);
    const secondary = vendorNamed(DISTRIBUTORS[dist === 0 ? 1 : dist === 1 ? 2 : 1]);
    let fnbWeek = 0;
    for (let d = DETAIL_START; d <= TODAY; d = addDays(d, 1)) {
      const wd = weekday(d);
      for (const dept of PLAN_DEPARTMENTS) {
        const inv = plannedSpend(p, d, dept).invoices;
        if (dept === "utilities") {
          owed.set(dept, (owed.get(dept) ?? 0) + inv);
          continue;
        }
        if (dept === "fnb") {
          fnbWeek += inv * 0.7;
          owed.set(dept, (owed.get(dept) ?? 0) + inv * 0.3);
        } else owed.set(dept, (owed.get(dept) ?? 0) + inv);
        if (wd === 0 || wd === 6) continue;
        const base = ACCRUAL_RANGE[dept];
        // Smaller hotels place smaller orders.
        const size = p.brand === "Hotelify Express" ? 0.6 : p.brand === "Hotelify Select" ? 0.88 : 1;
        const range = base ? ([base[0] * size, base[1] * size] as [number, number]) : undefined;
        const pool = vendorsFor(p.code, dept);
        if (!range || !pool.length) continue;
        for (let guard = 0; guard < 8; guard++) {
          const amount = roundTo(range[0] * (range[1] / range[0]) ** (r() ** 0.75));
          const have = owed.get(dept)!;
          if (amount > have) break;
          owed.set(dept, have - amount);
          out.push({ vendor: pick(r, pool), property: p, invoiceDate: d, amount });
        }
      }
      // Weekly distributor invoices on Mondays (primary 75%, secondary 25%).
      if (wd === 1 && fnbWeek > 0) {
        out.push({ vendor: primary, property: p, invoiceDate: d, amount: roundTo(fnbWeek * 0.75) });
        out.push({ vendor: secondary, property: p, invoiceDate: d, amount: roundTo(fnbWeek * 0.25) });
        fnbWeek = 0;
      }
      // Utilities bill once a month, for the month before, on fixed days.
      if (d.slice(8) === "06") {
        const month = owed.get("utilities") ?? 0;
        owed.set("utilities", 0);
        const water = WATER[p.code] ? 0.16 : 0;
        out.push({ vendor: vendorNamed(CITY_UTILITY[p.code]), property: p, invoiceDate: toBusinessDay(d), amount: roundTo(month * (0.88 - water)) });
        out.push({ vendor: vendorNamed(WASTE[p.code] ?? "Republic Waste"), property: p, invoiceDate: toBusinessDay(addDays(d, 3)), amount: roundTo(month * 0.12) });
        if (water) out.push({ vendor: vendorNamed(WATER[p.code]!), property: p, invoiceDate: toBusinessDay(addDays(d, 5)), amount: roundTo(month * water) });
      }
    }
  }
  // Group-wide invoices, allocated across the hotels: insurance and shared systems.
  for (const month of ["2026-08", "2026-09", "2026-10"]) {
    const d = toBusinessDay(`${month}-03`);
    out.push({ vendor: vendorNamed(month === "2026-09" ? "Chubb Commercial" : "Travelers Insurance"), property: null, invoiceDate: d, amount: roundTo(range(r, 44_000, 52_000)) });
    out.push({ vendor: vendorNamed("Lockbridge Software"), property: null, invoiceDate: toBusinessDay(`${month}-08`), amount: 9_480 });
    out.push({ vendor: vendorNamed("Hospitality Network Partners"), property: null, invoiceDate: toBusinessDay(`${month}-12`), amount: 6_215 });
  }
  return out.sort((a, b) => a.invoiceDate.localeCompare(b.invoiceDate) || a.amount - b.amount);
}

const GENERATED = generateInvoices();

/** Pay date: two business days before the due date, but not before three business days after receipt (time to approve). */
function payDateFor(invoiceDate: ISODate, dueDate: ISODate): ISODate {
  const byDue = subtractBusinessDays(dueDate, 2);
  const earliest = addBusinessDays(invoiceDate, 3);
  return byDue < earliest ? earliest : byDue;
}

const SENT_BACK_NOTES = ["Hold until the work is finished.", "Waiting on the signed delivery note."];
const VOID_NOTES = ["Vendor reissued the invoice under a new number.", "Entered twice from the inbox.", "Vendor credited the full amount."];

const generic: Draft[] = [];
const genericMeta: Plan[] = [];
{
  const drafts = GENERATED.map((g) => {
    const td = TERM_DAYS[g.vendor.netTerms];
    const dueDate = addDays(g.invoiceDate, td);
    const payDate = payDateFor(g.invoiceDate, dueDate);
    return { g, dueDate, payDate };
  });
  const plans: Plan[] = drafts.map(({ payDate }) => {
    if (payDate <= "2026-10-14") return { status: "paid" };
    if (payDate <= "2026-10-16") return { status: "processing", paymentStatus: "sent" };
    if (payDate === TODAY) return { status: "processing", paymentStatus: "processing" };
    return { status: "scheduled" };
  });
  // The approval queue: recent invoices not yet approved, mostly small, a few
  // utilities and large supplier invoices, each due after Oct 21.
  const recent = drafts.map((x, i) => ({ ...x, i })).filter((x) => x.g.invoiceDate >= "2026-10-08" && x.dueDate >= "2026-10-22" && plans[x.i].status === "scheduled");
  const qr = mulberry32(8_812);
  const large = recent.filter((x) => x.g.amount >= 12_000 || x.g.vendor.category === "utilities");
  const small = recent.filter((x) => x.g.amount < 12_000 && x.g.vendor.category !== "utilities");
  const pickN = <T,>(arr: T[], n: number) => {
    const a = [...arr];
    const out: T[] = [];
    while (out.length < n && a.length) out.push(a.splice(Math.floor(qr() * a.length), 1)[0]);
    return out;
  };
  const queue = [...pickN(large, 5), ...pickN(small, 21)];
  queue.sort((a, b) => b.g.amount - a.g.amount).forEach((x, k) => (plans[x.i] = { status: "needs-approval", amandaCurrent: k < 5 }));
  const firstSmall = queue.find((x) => !plans[x.i].amandaCurrent && x.g.vendor.status === "active");
  if (firstSmall) plans[firstSmall.i] = { status: "needs-approval", vendorNew: true };
  // One invoice past its due date that is still waiting on approval.
  const late = drafts.map((x, i) => ({ ...x, i })).find((x) => x.dueDate === "2026-10-16" && plans[x.i].status !== "paid" && x.g.amount < 8_000);
  if (late) plans[late.i] = { status: "needs-approval", overdue: true };
  // Three drafts from the inbox, two sent back, three voided.
  const left = (filter: (x: (typeof drafts)[number] & { i: number }) => boolean) => drafts.map((x, i) => ({ ...x, i })).filter((x) => filter(x) && plans[x.i].status === "scheduled");
  for (const x of pickN(left((x) => x.g.invoiceDate >= "2026-10-15"), 3)) plans[x.i] = { status: "draft" };
  for (const x of pickN(left((x) => x.g.invoiceDate >= "2026-10-01" && x.g.invoiceDate <= "2026-10-14"), 2)) plans[x.i] = { status: "sent-back" };
  const paidIdx = drafts.map((x, i) => ({ ...x, i })).filter((x) => plans[x.i].status === "paid" && x.g.amount < 3_000);
  for (const x of pickN(paidIdx, 3)) plans[x.i] = { status: "void" };

  drafts.forEach(({ g, dueDate, payDate }, i) => {
    const plan = plans[i];
    const keepPay = plan.status === "paid" || plan.status === "processing";
    const d = makeDraft(plan, g.vendor, g.property, { invoiceDate: g.invoiceDate, dueDate, payDate: keepPay || plan.status === "scheduled" ? payDate : undefined }, g.amount, rng);
    generic.push(d);
    genericMeta.push(plan);
  });
}

function makeDraft(plan: Plan, vendor: Vendor, property: Property | null, dates: { invoiceDate: ISODate; dueDate: ISODate; payDate?: ISODate }, total: number, r: () => number): Draft {
  const gl = glForVendor(vendor);
  const lines = lineItemsFor(gl, total, r);
  const receivedVia: ReceivedVia = ["utilities", "its"].includes(vendor.category) && r() < 0.5 ? "recurring" : pick(r, ["email", "email", "email", "vendor-portal", "upload"] as ReceivedVia[]);
  const receivedDate = plan.status === "draft" ? (dates.invoiceDate > "2026-10-16" ? dates.invoiceDate : dateBetween(r, "2026-10-16", "2026-10-19")) : dates.invoiceDate;
  const hasPo = GOODS_GL.has(gl) && r() < 0.82;
  const poNumber = hasPo ? `PO-${rangeInt(r, 2600, 3299)}` : undefined;
  const gm = property ? property.gmUserId : "u-priya";
  const receivedOk = !hasPo || plan.status !== "needs-approval" || r() < 0.85;
  const threeWay: Bill["threeWayMatch"] = {
    po: poNumber ? { number: poNumber, raisedBy: gm, raisedAt: addDays(dates.invoiceDate, -rangeInt(r, 2, 8)), amount: total } : null,
    receiving: poNumber && receivedOk ? { date: dates.invoiceDate, received: lines.reduce((s, l) => s + (l.unit === "ea" ? 0 : l.quantity), 0), ordered: lines.reduce((s, l) => s + (l.unit === "ea" ? 0 : l.quantity), 0), unit: lines[0].unit } : null,
    invoiceTotal: total,
  };
  const open = ["needs-approval", "draft", "sent-back", "scheduled"].includes(plan.status);
  const outlet = vendor.category === "fnb" && property ? property.outlets[0] : undefined;
  const allocation = property ? undefined : allocationFor(total, vendor.category === "nonop" ? "rooms" : "occupied-room-nights");
  const prefix = vendor.initials.replace(/[^A-Z]/g, "").slice(0, 2) || "IN";
  const d: Draft = {
    id: "",
    vendorId: vendor.id,
    invoiceNumber: `${prefix}-${rangeInt(r, 10_000, 99_999)}`,
    poNumber,
    propertyCode: property?.code,
    allocation,
    outletId: outlet?.id,
    department: departmentOfGl(gl),
    glAccount: gl,
    description: `${lines[0].description}${outlet ? ` · ${outlet.name}` : ""}`,
    lineItems: lines,
    subtotal: total,
    tax: 0,
    total,
    receivedVia,
    receivedAt: at(receivedDate, rangeInt(r, 6, 17), rangeInt(r, 0, 59)),
    invoiceDate: dates.invoiceDate,
    dueDate: dates.dueDate,
    netTerms: vendor.netTerms,
    period: periodOf(dates.invoiceDate),
    status: plan.status,
    flags: [],
    missingItems: [],
    threeWayMatch: threeWay,
    notes: [],
    attachments: [{ fileName: `${vendor.name.replace(/[^A-Za-z0-9]+/g, "-")}-${prefix}.pdf`, pages: rangeInt(r, 1, 3) }],
    createdBy: plan.status === "draft" ? "system" : pick(r, ["u-jordan", "u-jordan", "u-priya", gm]),
    method: "ach",
    payDate: dates.payDate,
    servicePeriod: vendor.category === "utilities" ? { start: addDays(dates.invoiceDate, -34), end: addDays(dates.invoiceDate, -4) } : undefined,
    workWindow: vendor.category === "pom" || vendor.category === "capex" ? { start: addDays(dates.invoiceDate, -rangeInt(r, 3, 12)), end: addDays(dates.invoiceDate, -1) } : undefined,
  };
  d.missingItems = missingFor(d, vendor, open);
  d.attachments[0].fileName = `${vendor.name.replace(/[^A-Za-z0-9]+/g, "-")}-${d.invoiceNumber}.pdf`;
  return d;
}

// FlexPay on large food, rooms and maintenance invoices: about $1M financed and
// still open, so outstanding FlexPay sits near 40% of the limit.
export const FLEXPAY_TARGET_OUTSTANDING = 1_050_000;
const flexCandidates = generic
  .map((d, i) => ({ d, i, plan: genericMeta[i] }))
  .filter(({ d, plan }) => ["paid", "scheduled", "processing"].includes(plan.status) && d.total > 7_500 && ["fnb", "rooms", "pom"].includes(d.department) && d.invoiceDate >= "2026-08-20")
  .map((c) => ({ ...c, score: Math.min(c.d.total, 60_000) * (0.5 + rng()) }))
  .sort((a, b) => b.score - a.score);
{
  const used: Partial<Record<PropertyCode, number>> = {};
  const headroom: Partial<Record<PropertyCode, number>> = { "NYC-MID": 216_000, "MIA-RBY": 30_000 };
  let open = 0;
  for (const { d, plan } of flexCandidates) {
    if (!d.propertyCode || open >= FLEXPAY_TARGET_OUTSTANDING) continue;
    d.method = d.total > 30_000 || rng() < 0.3 ? "flexpay60" : "flexpay30";
    const quote = buildPayment(d).flexpay!;
    const isOpen = plan.status !== "paid" || quote.repayDate >= TODAY;
    const brand = PROPERTY_BY_CODE.get(d.propertyCode)!.brand;
    const cap = FLEXPAY_SUB_LIMITS[brand] - (headroom[d.propertyCode] ?? 0);
    const next = (used[d.propertyCode] ?? 0) + (isOpen ? quote.totalRepay : 0);
    if (next > cap || (isOpen && open + quote.totalRepay > FLEXPAY_TARGET_OUTSTANDING * 1.05)) {
      d.method = "ach";
      continue;
    }
    used[d.propertyCode] = next;
    if (isOpen) open += quote.totalRepay;
  }
}

// Order generic bills by invoice date and number them from B-2000.
const order = generic.map((d, i) => ({ d, plan: genericMeta[i] })).sort((a, b) => a.d.invoiceDate.localeCompare(b.d.invoiceDate) || a.d.receivedAt.localeCompare(b.d.receivedAt));
order.forEach((o, i) => (o.d.id = `B-${2000 + i}`));

// Vendor first bills (for the "vendor's first bill" rule).
const allDraftsByDate = [...order.map((o) => o.d), ...namedBills].sort((a, b) => a.invoiceDate.localeCompare(b.invoiceDate));
const firstBillOfVendor = new Map<string, string>();
for (const b of allDraftsByDate) if (b.vendorId && !firstBillOfVendor.has(b.vendorId)) firstBillOfVendor.set(b.vendorId, b.id);

const genericBills: Bill[] = order.map(({ d, plan }, idx) => {
  const r = mulberry32(5000 + idx);
  const vendorIsNew = plan.vendorNew === true || (!!d.vendorId && firstBillOfVendor.get(d.vendorId) === d.id && d.invoiceDate >= "2026-10-01");
  const extra: HistoryEntry[] = [];
  let approvedCount = 0;
  if (plan.status === "needs-approval") {
    const payment = buildPayment(d);
    const chain = chainFor({ ...d, payment }, vendorIsNew);
    const amandaIdx = chain.findIndex((s) => s.userId === "u-amanda");
    approvedCount = plan.amandaCurrent && amandaIdx > 0 ? amandaIdx : 0;
  }
  if (plan.status === "sent-back") {
    const sender = gmFor(d) ?? "u-priya";
    extra.push({ actor: sender, action: "Sent back", timestamp: at(addBusinessDays(d.receivedAt.slice(0, 10), 2), 15, 20), detail: SENT_BACK_NOTES[idx % SENT_BACK_NOTES.length] });
  }
  if (plan.status === "void") extra.push({ actor: "u-priya", action: "Voided", timestamp: at(addBusinessDays(d.receivedAt.slice(0, 10), 1), 11, 45), detail: VOID_NOTES[idx % VOID_NOTES.length] });
  if (plan.status === "failed") extra.push({ actor: "system", action: "Payment failed", timestamp: at(addBusinessDays(d.payDate ?? TODAY, 1), 10, 2), detail: plan.returnCode === "R03" ? "R03 · No account / unable to locate" : "R04 · Invalid account number" });
  if (plan.status === "draft") {
    const missing: DraftField[] = idx % 3 === 0 ? ["vendor", "invoiceNumber", "glAccount", "property", "dueDate"] : idx % 3 === 1 ? ["glAccount", "property"] : ["dueDate", "poNumber", "outlet"];
    d.draftMissing = missing;
    if (missing.includes("vendor")) d.vendorId = null;
    void r;
  }
  const bill = finishBill(d, { status: plan.status, approvedCount, vendorIsNew, paymentStatus: plan.paymentStatus, returnCode: plan.returnCode, extraHistory: extra });
  if (plan.status === "sent-back") bill.notes = [SENT_BACK_NOTES[idx % SENT_BACK_NOTES.length]];
  return bill;
});

// Capex paid from each property's Reserve virtual account over the last 90
// days, so the reserve balances the bank reports follow from 4% monthly
// funding less what the reserve paid out.
const RESERVE_PROJECTS: { description: string; unit: string; gl: "1610" | "1620" }[] = [
  { description: "Guest room FF&E refresh, two floors", unit: "project", gl: "1610" },
  { description: "Lobby lighting retrofit", unit: "project", gl: "1620" },
  { description: "Mattress and box spring replacement", unit: "lot", gl: "1610" },
  { description: "Window replacement, phase 2", unit: "phase", gl: "1620" },
  { description: "Fitness center equipment", unit: "lot", gl: "1610" },
  { description: "Corridor carpet replacement", unit: "project", gl: "1620" },
];
const reserveCapexBills: Bill[] = (() => {
  const capexVendors = BASE_VENDORS.filter((v) => v.category === "capex" && v.status === "active");
  const windowStart = addDays(TODAY, -89);
  const paidFromReserve = (code: PropertyCode) => fromCents(genericBills.filter((b) => b.propertyCode === code && ["1610", "1620"].includes(b.glAccount) && b.payment.method === "ach" && (b.status === "paid" || b.status === "processing") && b.payment.payDate >= windowStart && b.payment.payDate <= TODAY).reduce((x, b) => x + toCents(b.total), 0));
  const out: Bill[] = [];
  let n = 600;
  PROPERTIES.forEach((p, i) => {
    const r = mulberry32(8_800 + i * 11);
    const funded = ["2026-08", "2026-09", "2026-10"].reduce((x, m) => x + reserveFundingAmount(p.code, m), 0);
    const budget = Math.round((funded * range(r, 0.6, 0.74) - paidFromReserve(p.code)) / 10) * 10;
    if (budget < 20_000) return;
    const parts = budget > 120_000 ? 3 : budget > 55_000 ? 2 : 1;
    let left = budget;
    for (let k = 0; k < parts; k++) {
      const amount = k === parts - 1 ? fromCents(toCents(left)) : Math.round((budget / parts) * range(r, 0.85, 1.15) / 10) * 10;
      left -= amount;
      const project = RESERVE_PROJECTS[(i + k * 2) % RESERVE_PROJECTS.length];
      const vendor = capexVendors[(i * 2 + k) % capexVendors.length];
      const payDate = nextBusinessDay(addDays(windowStart, 8 + Math.floor(((k + 0.5) / parts) * 70) + rangeInt(r, 0, 6)));
      const invoiceDate = subtractBusinessDays(payDate, 15);
      const id = `B-0${n++}`;
      const total = fromCents(toCents(amount));
      out.push(
        finishBill(
          named({
            id,
            vendorId: vendor.id,
            invoiceNumber: `${vendor.name.replace(/[^A-Z]/g, "").slice(0, 2) || "CX"}-${30_000 + rangeInt(r, 0, 69_999)}`,
            poNumber: `PO-${2_900 + n}`,
            propertyCode: p.code,
            department: "capex",
            glAccount: project.gl,
            lineItems: singleLine(project.description, project.unit, total),
            total,
            receivedVia: "email",
            receivedAt: at(invoiceDate, 9, 15),
            invoiceDate,
            dueDate: addDays(invoiceDate, 30),
            method: "ach",
            payDate,
            threeWayMatch: { po: { number: `PO-${2_900 + n}`, raisedBy: p.gmUserId, raisedAt: addDays(invoiceDate, -40), amount: total }, receiving: { date: addDays(invoiceDate, -2), received: 1, ordered: 1, unit: project.unit }, invoiceTotal: total },
            workWindow: { start: addDays(invoiceDate, -30), end: addDays(invoiceDate, -3) },
            createdBy: "u-priya",
            description: `${project.description} · ${p.shortName}`,
          }),
          { status: "paid", vendorIsNew: false }
        )
      );
    }
  });
  return out;
})();

export const BILLS: Bill[] = [...genericBills, ...namedBills, ...reserveCapexBills].sort((a, b) => a.id.localeCompare(b.id));

// Open bills post to the first open Sage Intacct period when their invoice month is closed.
for (const b of BILLS) {
  if (["needs-approval", "draft", "sent-back"].includes(b.status)) b.period = postingPeriodFor(b.invoiceDate);
}

/** Vendors with total spend and last-30-day spend filled in from bill history. */
export const VENDORS: Vendor[] = (() => {
  const since30 = addDays(TODAY, -30);
  return BASE_VENDORS.map((v) => {
    const paid = BILLS.filter((b) => b.vendorId === v.id && (b.status === "paid" || b.status === "processing"));
    const sum = (bs: Bill[]) => fromCents(bs.reduce((s, b) => s + toCents(b.total), 0));
    const totalSpend = Math.round(historicalSpend(v)) + sum(paid);
    const spendLast30Days = sum(paid.filter((b) => (b.payment.settledDate ?? b.payment.payDate) >= since30));
    const vendor = { ...v, totalSpend, spendLast30Days };
    if (v.name === "Lather and Co. Amenities") {
      // Bank details changed Oct 12 and are waiting in Vendors for Approval.
      vendor.bank = { ...v.bank, lastChangedAt: "2026-10-12T14:08:00-04:00" };
    }
    return vendor;
  });
})();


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

const AMOUNT_RANGE: Record<string, [number, number]> = {
  "5110": [2_400, 15_500], "5120": [1_500, 8_800], "5130": [800, 4_400], "5140": [600, 2_800],
  "5220": [1_800, 8_200], "5230": [2_400, 10_500], "5240": [900, 5_800], "5250": [4_000, 15_000],
  "6110": [2_500, 13_500], "6120": [900, 4_100], "6130": [200, 1_400], "6140": [150, 900],
  "6210": [1_500, 11_500], "6230": [400, 3_400],
  "6310": [9_000, 36_000], "6320": [2_000, 8_600], "6330": [1_500, 6_200], "6340": [900, 4_100],
  "6410": [1_800, 4_600], "6420": [400, 3_100],
  "6510": [600, 8_800], "6520": [1_200, 4_900], "6530": [1_800, 3_100], "6540": [1_500, 11_500],
  "7110": [18_000, 58_000], "7120": [40_000, 130_000],
  "1610": [24_000, 118_000], "1620": [30_000, 156_000],
};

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


const RECEIVED_LABEL: Record<ReceivedVia, string> = { email: "Received by email", upload: "Uploaded", recurring: "Created from recurring bill", "vendor-portal": "Received from vendor portal" };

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
  return chain.map((s, i) => {
    if (i < approvedCount) return { userId: s.userId, role: s.role, status: "approved", at: at(addBusinessDays(startAt, i), 9 + ((i * 3) % 8), 10 + ((i * 17) % 45)) };
    if (i === approvedCount && pendingFirst) return { userId: s.userId, role: s.role, status: "pending" };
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
    .filter((s) => s.status === "approved" && s.at)
    .map((s) => ({ actor: s.userId, action: "Approved", timestamp: s.at!, detail: s.role }));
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
    history.push({ actor: "system", action: payment.flexpay ? "Atmos paid the vendor by ACH" : "ACH payment sent", timestamp: at(payment.payDate, 14, 30), detail: `Trace ${payment.traceNumber}` });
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

const DEPT_WEIGHTS: [Department, number][] = [
  ["fnb", 30],
  ["rooms", 17],
  ["utilities", 13],
  ["pom", 12],
  ["ag", 9],
  ["its", 6],
  ["sm", 5],
  ["nonop", 2],
  ["capex", 3],
];

const VENDOR_WEIGHT: Record<string, number> = { Sysco: 7, "US Foods": 6, "Gordon Food Service": 3, Ecolab: 3, Cintas: 2, "City Power and Light": 2 };

const billableVendors = BASE_VENDORS.filter((v) => v.status === "active");

function weightedDept(r: () => number): Department {
  const total = DEPT_WEIGHTS.reduce((s, [, w]) => s + w, 0);
  let x = r() * total;
  for (const [d, w] of DEPT_WEIGHTS) {
    x -= w;
    if (x <= 0) return d;
  }
  return "fnb";
}

function weightedVendor(r: () => number, dept: Department): Vendor {
  const pool = billableVendors.filter((v) => v.category === dept);
  const total = pool.reduce((s, v) => s + (VENDOR_WEIGHT[v.name] ?? 1), 0);
  let x = r() * total;
  for (const v of pool) {
    x -= VENDOR_WEIGHT[v.name] ?? 1;
    if (x <= 0) return v;
  }
  return pool[0];
}

type Plan = { status: BillStatus; vendor?: string; property?: PropertyCode; amandaCurrent?: boolean; overdue?: boolean; paymentStatus?: LedgerStatus; returnCode?: Bill["returnCode"]; vendorNew?: boolean };

const plans: Plan[] = [];
// History for the named vendors, so "last 4 bills" and averages have data.
const FORCED: [string, PropertyCode | null, number][] = [
  ["Sysco", "NYC-MID", 6],
  ["US Foods", "MIA-RBY", 4],
  ["Coastal Linen Co.", "BOS-HBR", 2],
  ["Ecolab", null, 2],
  ["Otis Elevator", "NYC-MID", 2],
  ["City Power and Light", "NYC-MID", 2],
  ["Cintas", null, 2],
  ["Greenline Grounds", "MIA-RBY", 2],
  ["Metro Fiber", "ORD-APT", 3],
  ["Lather and Co. Amenities", "SFO-UNS", 2],
  ["Gotham Waste Services", "NYC-MID", 3],
  ["Summit HVAC", "DEN-LDO", 2],
  ["Harbor Printing", "BOS-HBR", 2],
  ["Bayside Plumbing", "SAN-GAS", 2],
];
for (const [vendor, property, n] of FORCED) for (let i = 0; i < n; i++) plans.push({ status: "paid", vendor, property: property ?? undefined });

for (let i = 0; i < 5; i++) plans.push({ status: "needs-approval", amandaCurrent: true });
plans.push({ status: "needs-approval", overdue: true });
plans.push({ status: "needs-approval", vendorNew: true });
for (let i = 0; i < 5; i++) plans.push({ status: "needs-approval" });
for (let i = 0; i < 3; i++) plans.push({ status: "draft" });
for (let i = 0; i < 29; i++) plans.push({ status: "scheduled" });
plans.push({ status: "processing", paymentStatus: "processing" }, { status: "processing", paymentStatus: "processing" }, { status: "processing", paymentStatus: "sent" }, { status: "processing", paymentStatus: "sent" });
for (let i = 0; i < 4; i++) plans.push({ status: "sent-back" });
plans.push({ status: "failed", paymentStatus: "failed", returnCode: "R03" }, { status: "failed", paymentStatus: "failed", returnCode: "R04" });
for (let i = 0; i < 3; i++) plans.push({ status: "void" });
const GENERIC_COUNT = 308;
while (plans.length < GENERIC_COUNT) plans.push({ status: "paid" });

const AMANDA_GLS = ["5110", "6310", "5250", "6110", "5230"];

function pickVendorAndProperty(plan: Plan, r: () => number): { vendor: Vendor; property: Property | null } {
  if (plan.vendor) {
    const vendor = vendorNamed(plan.vendor);
    return { vendor, property: plan.property ? PROPERTY_BY_CODE.get(plan.property)! : null };
  }
  let vendor: Vendor;
  if (plan.amandaCurrent) {
    const gl = AMANDA_GLS[rangeInt(r, 0, AMANDA_GLS.length - 1)];
    const pool = billableVendors.filter((v) => glForVendor(v) === gl && v.w9 === "on-file");
    vendor = pick(r, pool);
  } else {
    vendor = weightedVendor(r, weightedDept(r));
  }
  const nationalAllocatable = vendor.propertiesServed.length === PROPERTIES.length && ["ag", "its", "nonop"].includes(vendor.category);
  if (nationalAllocatable && r() < 0.35 && !plan.amandaCurrent) return { vendor, property: null };
  const code = pick(r, vendor.propertiesServed);
  return { vendor, property: PROPERTY_BY_CODE.get(code)! };
}

function datesFor(plan: Plan, termDays: number, r: () => number): { invoiceDate: ISODate; dueDate: ISODate; payDate?: ISODate } | null {
  const td = termDays;
  switch (plan.status) {
    case "paid": {
      const cap = addDays("2026-10-16", -td);
      const latest = cap > "2026-10-09" ? "2026-10-09" : cap;
      if (latest < "2026-08-01") return null;
      // Skewed toward the latest feasible date: recent months carry more paid bills.
      const span = diffDays("2026-08-01", latest);
      const invoiceDate = addDays(latest, -Math.floor(span * r() * r()));
      const dueDate = addDays(invoiceDate, td);
      const payDate = subtractBusinessDays(dueDate, 2) < invoiceDate ? nextBusinessDay(invoiceDate) : subtractBusinessDays(dueDate, 2);
      if (payDate > "2026-10-14") return null;
      return { invoiceDate, dueDate, payDate };
    }
    case "scheduled": {
      if (td < 10) return null;
      const lo = addDays("2026-10-23", 0);
      const hi = addDays("2026-10-17", td) > "2026-11-27" ? "2026-11-27" : addDays("2026-10-17", td);
      if (hi < lo) return null;
      const dueDate = dateBetween(r, lo, hi);
      return { invoiceDate: addDays(dueDate, -td), dueDate };
    }
    case "processing": {
      const payDate = plan.paymentStatus === "processing" ? TODAY : pick(r, ["2026-10-15", "2026-10-16"]);
      const dueDate = addBusinessDays(payDate, 2);
      const invoiceDate = addDays(dueDate, -td);
      if (invoiceDate > "2026-10-12") return null;
      return { invoiceDate, dueDate, payDate };
    }
    case "failed": {
      const payDate = pick(r, ["2026-10-13", "2026-10-14"]);
      const dueDate = addBusinessDays(payDate, 2);
      const invoiceDate = addDays(dueDate, -td);
      if (invoiceDate > "2026-10-10") return null;
      return { invoiceDate, dueDate, payDate };
    }
    case "needs-approval": {
      if (plan.overdue) {
        const dueDate = "2026-10-16";
        const invoiceDate = addDays(dueDate, -td);
        if (td < 7) return null;
        return { invoiceDate, dueDate };
      }
      if (td < 10) return null;
      const invoiceDate = dateBetween(r, "2026-10-05", "2026-10-17");
      const dueDate = addDays(invoiceDate, td);
      if (dueDate < "2026-10-22") return null;
      return { invoiceDate, dueDate };
    }
    case "draft": {
      const invoiceDate = dateBetween(r, "2026-10-14", "2026-10-18");
      return { invoiceDate, dueDate: addDays(invoiceDate, Math.max(td, 10)) };
    }
    case "sent-back": {
      const invoiceDate = dateBetween(r, "2026-10-01", "2026-10-14");
      return { invoiceDate, dueDate: addDays(invoiceDate, Math.max(td, 15)) };
    }
    case "void": {
      const invoiceDate = dateBetween(r, "2026-08-10", "2026-10-12");
      return { invoiceDate, dueDate: addDays(invoiceDate, td) };
    }
  }
}

const SENT_BACK_NOTES = [
  "Quantities don't match the receiving log. Please confirm with the vendor.",
  "Wrong property. This belongs to the Boston order.",
  "Needs the signed work order attached.",
  "Price per case is above the contract rate. Please check.",
];
const VOID_NOTES = ["Vendor reissued the invoice under a new number.", "Entered twice from the inbox.", "Vendor credited the full amount."];

const generic: Draft[] = [];
const genericMeta: Plan[] = [];
let attempts = 0;
for (const plan of plans) {
  let built: Draft | null = null;
  while (!built && attempts < 20_000) {
    attempts++;
    const r = rng;
    const { vendor, property } = pickVendorAndProperty(plan, r);
    const terms = vendor.netTerms;
    const dates = datesFor(plan, TERM_DAYS[terms], r);
    if (!dates) {
      if (plan.vendor) {
        // Forced vendors always get a paid history bill: fall back to an early date.
        const invoiceDate = dateBetween(r, "2026-08-01", "2026-09-10");
        const dueDate = addDays(invoiceDate, TERM_DAYS[terms]);
        built = makeDraft(plan, vendor, property, { invoiceDate, dueDate, payDate: subtractBusinessDays(dueDate, 2) < invoiceDate ? nextBusinessDay(invoiceDate) : subtractBusinessDays(dueDate, 2) }, r);
      }
      continue;
    }
    built = makeDraft(plan, vendor, property, dates, r);
  }
  if (built) {
    generic.push(built);
    genericMeta.push(plan);
  }
}

function makeDraft(plan: Plan, vendor: Vendor, property: Property | null, dates: { invoiceDate: ISODate; dueDate: ISODate; payDate?: ISODate }, r: () => number): Draft {
  const gl = glForVendor(vendor);
  const [lo, hi] = AMOUNT_RANGE[gl] ?? [500, 5_000];
  const scale = property ? Math.sqrt(property.rooms / 260) : 2.6;
  let total = roundTo(range(r, lo, hi) * scale);
  if (plan.amandaCurrent) total = roundTo(range(r, 10_600, 46_000));
  if (vendor.name === "Metro Fiber") total = 3_860;
  if (vendor.name === "Otis Elevator") total = 2_450;
  if (vendor.name === "Coastal Linen Co.") total = roundTo(range(r, 8_200, 9_300));
  const lines = lineItemsFor(gl, total, r);
  const receivedVia: ReceivedVia = ["utilities", "its"].includes(vendor.category) && r() < 0.5 ? "recurring" : pick(r, ["email", "email", "email", "vendor-portal", "upload"] as ReceivedVia[]);
  const receivedDate = plan.status === "draft" ? dateBetween(r, "2026-10-16", "2026-10-19") : dates.invoiceDate;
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
  const allocation = property ? undefined : allocationFor(total, pick(r, ["occupied-room-nights", "rooms", "headcount", "equal"] as const));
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

// FlexPay on ~8% of bills, weighted to large bills (capex, F&B, chemicals).
const flexCandidates = generic
  .map((d, i) => ({ d, i, plan: genericMeta[i] }))
  .filter(({ d, plan }) => ["paid", "scheduled", "processing"].includes(plan.status) && d.total > 6_000 && ["capex", "fnb", "rooms"].includes(d.department) && !plan.vendor)
  .map((c) => ({ ...c, score: Math.min(c.d.total, 60_000) * (c.d.department === "capex" ? 1.6 : c.d.glAccount === "5240" ? 1.6 : 1) * (0.5 + rng()) }))
  .sort((a, b) => b.score - a.score)
  .slice(0, 24);
for (const { d } of flexCandidates) {
  d.method = d.total > 40_000 || rng() < 0.3 ? "flexpay60" : "flexpay30";
}

// Keep each property's open FlexPay balance inside its sub-limit, with room
// at Midtown for the Otis modernization (B-1004) and at Resort Bay for B-0904.
{
  const headroom: Partial<Record<PropertyCode, number>> = { "NYC-MID": 216_000, "MIA-RBY": 30_000 };
  const used: Partial<Record<PropertyCode, number>> = {};
  for (const { d, plan } of flexCandidates.slice().sort((a, b) => a.d.invoiceDate.localeCompare(b.d.invoiceDate))) {
    if (!d.propertyCode) continue;
    const quote = buildPayment(d).flexpay!;
    const open = plan.status !== "paid" || quote.repayDate >= TODAY;
    if (!open) continue;
    const brand = PROPERTY_BY_CODE.get(d.propertyCode)!.brand;
    const cap = FLEXPAY_SUB_LIMITS[brand] - (headroom[d.propertyCode] ?? 0);
    const next = (used[d.propertyCode] ?? 0) + quote.totalRepay;
    if (next > cap) d.method = "ach";
    else used[d.propertyCode] = next;
  }
}

// Order generic bills by invoice date and number them around the named ids.
const order = generic.map((d, i) => ({ d, plan: genericMeta[i] })).sort((a, b) => a.d.invoiceDate.localeCompare(b.d.invoiceDate) || a.d.receivedAt.localeCompare(b.d.receivedAt));
const RESERVED = new Set(namedBills.map((b) => b.id));
let nextId = 690;
for (const o of order) {
  while (RESERVED.has(`B-${String(nextId).padStart(4, "0")}`)) nextId++;
  o.d.id = `B-${String(nextId).padStart(4, "0")}`;
  nextId++;
}
if (nextId > 1001) throw new Error("Generated bill ids ran into the named range");

// Vendor first bills (for the "vendor's first bill" rule).
const allDraftsByDate = [...order.map((o) => o.d), ...namedBills].sort((a, b) => a.invoiceDate.localeCompare(b.invoiceDate));
const firstBillOfVendor = new Map<string, string>();
for (const b of allDraftsByDate) if (b.vendorId && !firstBillOfVendor.has(b.vendorId)) firstBillOfVendor.set(b.vendorId, b.id);

const genericBills: Bill[] = order.map(({ d, plan }, idx) => {
  const r = mulberry32(5000 + idx);
  const vendorIsNew = plan.vendorNew === true || (!!d.vendorId && firstBillOfVendor.get(d.vendorId) === d.id && !plan.vendor);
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


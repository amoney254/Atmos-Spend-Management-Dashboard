import type { Bill, DataSource, GroupOnBooks, Property, PropertyCode, Vendor } from "@/lib/types";
import { addDays, diffDays, type ISODate } from "@/lib/dates";
import { TODAY } from "@/lib/seed/now";
import { CONNECTIONS } from "@/lib/seed/connections";
import { DAYS_ELAPSED_MTD } from "@/lib/seed/properties";
import { mulberry32 } from "@/lib/seed/rng";
import { DEPARTMENT_LABEL, DEPARTMENT_SHORT } from "@/lib/config/usali";
import { formatCurrency, formatDate, formatNumber, formatPercent } from "@/lib/format";
import { PROPERTIES, propertyByCode } from "./properties";
import { billAmountFor, billPropertyCodes, costPerOccupiedRoom, budgetCostPerOccupiedRoom, isCostBill, sum } from "./bills";

export type PmsFact = { label: string; value: string; sublabel?: string; source: DataSource; tone?: "negative" };

export type PmsContext = {
  facts: PmsFact[];
  groups: GroupOnBooks[];
  /** Short one-liner for table cells. */
  headline: string;
  /** Primary source for the card header ("Opera Cloud", "Mews"). */
  source: string;
  syncedAt: string;
};

const MONTH = "2026-10";

function money(v: number): string {
  return formatCurrency(v, { cents: true });
}

function syncOf(name: DataSource): string {
  return CONNECTIONS.find((c) => c.name === name)?.lastSyncAt ?? "2026-10-19T12:56:00Z";
}

function pmsOf(props: Property[]): DataSource {
  const opera = props.filter((p) => p.pms === "Opera Cloud").length;
  return opera >= props.length - opera ? "Opera Cloud" : "Mews";
}

function pmsSourceLabel(props: Property[]): string {
  const kinds = new Set(props.map((p) => p.pms));
  return kinds.size > 1 ? "Opera Cloud and Mews" : props[0]?.pms ?? "Opera Cloud";
}

function weighted(props: Property[], f: (p: Property) => number): number {
  const rooms = props.reduce((s, p) => s + p.rooms, 0);
  return rooms ? props.reduce((s, p) => s + f(p) * p.rooms, 0) / rooms : 0;
}

/** Deterministic per-bill variation for facts that need a PMS/GL lookup we don't model in full. */
function seededFor(id: string, salt: number): () => number {
  let h = salt;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) | 0;
  return mulberry32(h);
}

function dateRange(start: ISODate, end: ISODate): string {
  const s = formatDate(start);
  const e = formatDate(end);
  return start.slice(0, 7) === end.slice(0, 7) ? `${s}–${e.split(" ")[1]}` : `${s} – ${e}`;
}

export function groupsInWindow(props: Property[], from: ISODate, days: number): GroupOnBooks[] {
  const to = addDays(from, days);
  return props.flatMap((p) => p.groupsOnBooks).filter((g) => g.arrival <= to && g.departure >= from).sort((a, b) => a.arrival.localeCompare(b.arrival));
}

export function groupLine(g: GroupOnBooks): string {
  return `${g.roomsPerNight} rooms ${dateRange(g.arrival, g.departure)}`;
}

function vendorHistory(bills: Bill[], bill: Bill, code: PropertyCode | null, n: number): Bill[] {
  return bills
    .filter((b) => b.id !== bill.id && b.vendorId === bill.vendorId && isCostBill(b) && b.invoiceDate <= bill.invoiceDate && (!code || billPropertyCodes(b).includes(code)))
    .sort((a, b) => b.invoiceDate.localeCompare(a.invoiceDate))
    .slice(0, n);
}

function costLine(bills: Bill[], bill: Bill, scope: string | null): PmsFact {
  const actual = costPerOccupiedRoom(bills, scope, MONTH, [bill.department]);
  const budget = budgetCostPerOccupiedRoom(scope, [bill.department]);
  return {
    label: `${DEPARTMENT_SHORT[bill.department]} cost per occupied room, MTD`,
    value: money(actual),
    sublabel: `Budget ${money(budget)}`,
    source: "Sage Intacct",
    tone: actual > budget ? "negative" : undefined,
  };
}

/**
 * Operating facts from the PMS (and POS, payroll and GL) for a bill, chosen
 * by department. Facts only — no interpretation.
 */
export function pmsContextForBill(bill: Bill, bills: Bill[], vendor: Vendor | undefined): PmsContext {
  const codes = billPropertyCodes(bill);
  const props = codes.length ? codes.map((c) => propertyByCode(c)!).filter(Boolean) : PROPERTIES;
  const single = props.length === 1 ? props[0] : null;
  const scope = single?.code ?? null;
  const pms = pmsOf(props);
  const facts: PmsFact[] = [];
  let groups: GroupOnBooks[] = [];
  const r = seededFor(bill.id, 17);

  switch (bill.department) {
    case "fnb": {
      const occ7 = weighted(props, (p) => p.occupancyNext7);
      const typical = weighted(props, (p) => p.typicalOccupancyOctober);
      facts.push({ label: "Occupancy, next 7 days", value: formatPercent(occ7), sublabel: `Typical October ${formatPercent(typical)}`, source: pms });
      const outlet = single?.outlets.find((o) => o.id === bill.outletId);
      const covers = outlet ? outlet.coversLast14Days : props.reduce((s, p) => s + p.outlets.reduce((x, o) => x + o.coversLast14Days, 0), 0);
      facts.push({ label: "Covers, last 14 days", value: formatNumber(covers), sublabel: outlet ? outlet.name : "All outlets", source: "Micros" });
      groups = groupsInWindow(props, TODAY, 14);
      facts.push({
        label: "Groups on the books, next 14 days",
        value: groups.length ? `${groups.length} ${groups.length === 1 ? "group" : "groups"}` : "None",
        sublabel: groups.length ? `${formatNumber(groups.reduce((s, g) => s + g.banquetCovers, 0))} banquet covers on BEOs` : undefined,
        source: pms,
      });
      facts.push(costLine(bills, bill, scope));
      const last4 = vendorHistory(bills, bill, scope, 4);
      if (last4.length) {
        facts.push({
          label: `${vendor?.name ?? "Vendor"}, last ${last4.length} bills here`,
          value: money(sum(last4.map((b) => (scope ? billAmountFor(b, scope) : b.total))) / last4.length),
          sublabel: `Average · last ${formatDate(last4[0].invoiceDate)}`,
          source: "Sage Intacct",
        });
      }
      break;
    }
    case "rooms": {
      const orn = props.reduce((s, p) => s + p.occupiedRoomNightsMtd, 0);
      facts.push({ label: "Occupied room nights, MTD", value: formatNumber(orn), sublabel: `Oct 1–${DAYS_ELAPSED_MTD} · ${props.length === 1 ? props[0].shortName : `${props.length} properties`}`, source: pms });
      facts.push(costLine(bills, bill, scope));
      facts.push({ label: "Occupancy, MTD", value: formatPercent(weighted(props, (p) => p.occupancyMtd)), sublabel: `Typical October ${formatPercent(weighted(props, (p) => p.typicalOccupancyOctober))}`, source: pms });
      break;
    }
    case "utilities": {
      const period = bill.servicePeriod ?? { start: addDays(bill.invoiceDate, -34), end: addDays(bill.invoiceDate, -4) };
      const days = diffDays(period.start, period.end) + 1;
      const occ = weighted(props, (p) => p.occupancySameMonthLastYear) + (r() * 6 - 3);
      const roomNights = Math.round(props.reduce((s, p) => s + p.rooms, 0) * (occ / 100) * days);
      facts.push({ label: "Occupancy over the billing period", value: formatPercent(occ), sublabel: dateRange(period.start, period.end), source: pms });
      facts.push({ label: "Cost per occupied room night", value: money(bill.total / Math.max(1, roomNights)), sublabel: `${formatNumber(roomNights)} occupied room nights`, source: pms });
      const ly = Math.round(bill.total * (0.86 + r() * 0.18) * 100) / 100;
      facts.push({ label: "Same period last year", value: money(ly), sublabel: `${dateRange(addDays(period.start, -365), addDays(period.end, -365))}, 2025`, source: "Sage Intacct" });
      break;
    }
    case "ag": {
      const headcount = props.reduce((s, p) => s + p.headcount, 0);
      facts.push({ label: "Headcount", value: formatNumber(headcount), sublabel: props.length === 1 ? props[0].shortName : `${props.length} properties`, source: "ADP" });
      const deptCost = sum(bills.filter((b) => isCostBill(b) && b.period === MONTH && b.department === "ag" && codes.some((c) => billPropertyCodes(b).includes(c))).map((b) => (scope ? billAmountFor(b, scope) : b.total)));
      facts.push({ label: "A&G cost per employee, MTD", value: money(deptCost / Math.max(1, headcount)), sublabel: `${money(deptCost)} across ${DEPARTMENT_LABEL.ag.toLowerCase()}`, source: "Sage Intacct" });
      break;
    }
    case "pom":
    case "capex": {
      const window = bill.workWindow ?? { start: bill.invoiceDate, end: addDays(bill.invoiceDate, 7) };
      const ooo = bill.glAccount === "6530" || bill.id === "B-1004" ? 0 : props.reduce((s, p) => s + p.roomsOutOfOrder, 0);
      facts.push({ label: "Rooms out of order, work window", value: formatNumber(ooo), sublabel: dateRange(window.start, window.end), source: pms });
      const future = window.start > TODAY;
      const occ = future ? weighted(props, (p) => p.typicalOccupancyOctober) - 2 + r() * 4 : weighted(props, (p) => p.occupancyMtd) + r() * 4 - 2;
      facts.push({ label: future ? "Occupancy on the books, work dates" : "Occupancy, work dates", value: formatPercent(occ), sublabel: dateRange(window.start, window.end), source: pms });
      if (single) facts.push({ label: "Rooms", value: formatNumber(single.rooms), sublabel: single.shortName, source: pms });
      break;
    }
    case "its": {
      facts.push({ label: "Rooms", value: formatNumber(props.reduce((s, p) => s + p.rooms, 0)), sublabel: props.length === 1 ? props[0].shortName : `${props.length} properties`, source: pms });
      if (vendor?.contract.status === "on-file" && vendor.contract.monthlyAmount) facts.push({ label: "Contract, monthly", value: money(vendor.contract.monthlyAmount), sublabel: `Through ${formatDate(vendor.contract.end)}, ${vendor.contract.end.slice(0, 4)}`, source: "Sage Intacct" });
      const last3 = vendorHistory(bills, bill, scope, 3);
      if (last3.length) facts.push({ label: `Last ${last3.length} bills`, value: last3.map((b) => formatCurrency(scope ? billAmountFor(b, scope) : b.total)).join(" · "), sublabel: last3.map((b) => formatDate(b.invoiceDate)).join(" · "), source: "Sage Intacct" });
      break;
    }
    default: {
      facts.push({ label: "Occupancy, MTD", value: formatPercent(weighted(props, (p) => p.occupancyMtd)), sublabel: `Typical October ${formatPercent(weighted(props, (p) => p.typicalOccupancyOctober))}`, source: pms });
      const rev4 = props.reduce((s, p) => s + p.revenueOnBooksByWeek.slice(0, 4).reduce((a, b) => a + b, 0), 0);
      facts.push({ label: "Revenue on the books, next 4 weeks", value: formatCurrency(rev4, { compact: true }), sublabel: "Rooms, groups and F&B", source: pms });
      facts.push({ label: "Rooms", value: formatNumber(props.reduce((s, p) => s + p.rooms, 0)), sublabel: props.length === 1 ? props[0].shortName : `${props.length} properties`, source: pms });
    }
  }

  const headline = groups.length ? `Group on the books · ${groupLine(groups[0])}` : facts[0] ? `${facts[0].label} · ${facts[0].value}` : "";
  return { facts, groups, headline, source: pmsSourceLabel(props), syncedAt: syncOf(pms) };
}

/** Same component, for a card transaction: property + department facts. */
export function pmsContextForProperty(code: PropertyCode, department: Bill["department"], bills: Bill[]): PmsContext {
  const p = propertyByCode(code)!;
  const pseudo = { id: `ctx-${code}-${department}`, department, propertyCode: code, allocation: undefined, outletId: p.outlets[0]?.id, invoiceDate: TODAY, total: 0, glAccount: "", vendorId: null } as unknown as Bill;
  return pmsContextForBill(pseudo, bills, undefined);
}

const headlineCache = new WeakMap<Bill[], Map<string, string>>();

/** Table one-liner for a bill, cached per bills snapshot. */
export function pmsHeadline(bill: Bill, bills: Bill[], vendor: Vendor | undefined): string {
  let byId = headlineCache.get(bills);
  if (!byId) {
    byId = new Map();
    headlineCache.set(bills, byId);
  }
  const key = `${bill.id}:${bill.department}:${bill.propertyCode ?? "alloc"}`;
  let h = byId.get(key);
  if (h === undefined) {
    h = pmsContextForBill(bill, bills, vendor).headline;
    byId.set(key, h);
  }
  return h;
}

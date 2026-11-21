import type { AtmosCard, CardFrequency, CardStatement, CardTransaction, CardType, Department, PropertyCode, PropertyOwner } from "@/lib/types";
import { allocate } from "@/lib/logic/allocation";
import { addDays, diffDays, type ISODate } from "@/lib/dates";
import { fromCents, toCents } from "@/lib/logic/money";
import { cashBackFor } from "@/lib/config/rewards";
import { CARD_LIMIT, CARD_SUB_LIMITS } from "@/lib/config/credit";
import { authorizeCardCharge } from "@/lib/logic/card-limits";
import { detectRecurring } from "@/lib/logic/recurring-detection";
import { mulberry32, range, rangeInt } from "./rng";
import { PROPERTIES, PMS_SOFTWARE } from "./properties";
import { PLAN_DEPARTMENTS, plannedRange, plannedSpend } from "./budget-plan";
import { autopayDate, statementClose, statementDue, statementStart } from "@/lib/logic/statement-dates";
import { TODAY } from "./now";
import { USERS } from "./users";

// ΛTMOS Corporate Card: a charge card. A statement covers the calendar month,
// closes on its last day and is due 21 days later; autopay pays 3 days
// before (lib/logic/statement-dates.ts). ~3,100 charges a month on 45 cards.

const rng = mulberry32(31_337);

type Merchant = { name: string; mcc: string; category: string; department: Department; gl: string; range: [number, number]; weight: number };

const MERCHANTS: Merchant[] = [
  { name: "Sysco", mcc: "5141", category: "Food and beverage", department: "fnb", gl: "5110", range: [180, 2_400], weight: 6 },
  { name: "US Foods", mcc: "5141", category: "Food and beverage", department: "fnb", gl: "5110", range: [150, 2_100], weight: 4 },
  { name: "Restaurant Depot", mcc: "5300", category: "Food and beverage", department: "fnb", gl: "5110", range: [140, 1_400], weight: 5 },
  { name: "Whole Foods Market", mcc: "5411", category: "Food and beverage", department: "fnb", gl: "5110", range: [80, 620], weight: 5 },
  { name: "Instacart Business", mcc: "5411", category: "Food and beverage", department: "fnb", gl: "5110", range: [120, 540], weight: 3 },
  { name: "Ferrara Bakery", mcc: "5462", category: "Food and beverage", department: "fnb", gl: "5110", range: [90, 380], weight: 2 },
  { name: "Dairy Fresh Wholesale", mcc: "5451", category: "Food and beverage", department: "fnb", gl: "5110", range: [80, 720], weight: 2 },
  { name: "Total Wine and More", mcc: "5921", category: "Beverage", department: "fnb", gl: "5120", range: [120, 1_800], weight: 2 },
  { name: "Webstaurant Store", mcc: "5046", category: "China, glass and silver", department: "fnb", gl: "5130", range: [90, 1_600], weight: 3 },
  { name: "Costco Business Center", mcc: "5300", category: "Food and beverage", department: "fnb", gl: "5110", range: [120, 1_900], weight: 3 },
  { name: "Ecolab", mcc: "5169", category: "Cleaning and janitorial", department: "rooms", gl: "5240", range: [140, 1_500], weight: 2 },
  { name: "CleanSource Janitorial", mcc: "5087", category: "Cleaning and janitorial", department: "rooms", gl: "5240", range: [90, 900], weight: 3 },
  { name: "Uline", mcc: "5113", category: "Cleaning and janitorial", department: "rooms", gl: "5240", range: [70, 1_100], weight: 2 },
  { name: "Hotel Amenity Direct", mcc: "5139", category: "Guest amenities", department: "rooms", gl: "5220", range: [120, 1_400], weight: 3 },
  { name: "Lather and Co. Amenities", mcc: "5139", category: "Guest amenities", department: "rooms", gl: "5220", range: [200, 1_200], weight: 1 },
  { name: "Linen Outlet Pro", mcc: "5137", category: "Laundry and linen", department: "rooms", gl: "5230", range: [90, 1_300], weight: 2 },
  { name: "Home Depot Pro", mcc: "5200", category: "Maintenance and repairs", department: "pom", gl: "6510", range: [70, 1_800], weight: 6 },
  { name: "Lowe's", mcc: "5200", category: "Maintenance and repairs", department: "pom", gl: "6510", range: [60, 1_200], weight: 3 },
  { name: "Grainger", mcc: "5085", category: "Maintenance and repairs", department: "pom", gl: "6510", range: [60, 2_200], weight: 3 },
  { name: "Ace Hardware", mcc: "5251", category: "Maintenance and repairs", department: "pom", gl: "6510", range: [40, 260], weight: 3 },
  { name: "SiteOne Landscape Supply", mcc: "5261", category: "Grounds and landscaping", department: "pom", gl: "6520", range: [60, 900], weight: 1 },
  { name: "Staples", mcc: "5111", category: "Office supplies", department: "ag", gl: "6130", range: [45, 480], weight: 4 },
  { name: "Amazon Business", mcc: "5999", category: "Office supplies", department: "ag", gl: "6130", range: [40, 650], weight: 5 },
  { name: "Zoom", mcc: "5734", category: "Software", department: "its", gl: "6420", range: [16, 220], weight: 1 },
  { name: "Adobe", mcc: "5734", category: "Software", department: "its", gl: "6420", range: [30, 180], weight: 1 },
  { name: "Canva", mcc: "5734", category: "Software", department: "its", gl: "6420", range: [15, 120], weight: 1 },
  { name: "Best Buy Business", mcc: "5732", category: "Electronics", department: "its", gl: "6410", range: [80, 1_600], weight: 1 },
  { name: "Google Ads", mcc: "7311", category: "Advertising", department: "sm", gl: "6210", range: [250, 3_200], weight: 2 },
  { name: "Meta Ads", mcc: "7311", category: "Advertising", department: "sm", gl: "6210", range: [150, 2_400], weight: 2 },
  { name: "Vistaprint", mcc: "7338", category: "Printing and collateral", department: "sm", gl: "6230", range: [90, 900], weight: 2 },
  { name: "FedEx Office", mcc: "7338", category: "Printing and collateral", department: "sm", gl: "6230", range: [60, 1_200], weight: 2 },
];

export const CARD_CATEGORIES = [...new Set([...MERCHANTS.map((m) => m.category), "Ground transportation", "Meals with guests", "Gift cards", "Furniture and fixtures"])];

type Holder = { id: string; name: string; title: string; property: PropertyCode; role: "General Manager" | "Department Head" | "AP Manager" | "Regional Controller" };

const TITLES = ["Executive Chef", "Executive Housekeeper", "Chief Engineer", "Director of Sales", "F&B Director", "Front Office Manager"];
const FIRST = ["Marisol", "Devon", "Keiko", "Rashid", "Elena", "Tomas", "Grace", "Hector", "Imani", "Victor", "Lena", "Omar", "Sofia", "Andre", "Bianca", "Caleb", "Dahlia", "Ezra", "Farah", "Gavin", "Hana", "Isaac", "Jade", "Kofi", "Lucia", "Mateo", "Nadia", "Oscar", "Paloma", "Rafael"];
const LAST = ["Quinones", "Bishop", "Tanaka", "Haddad", "Petrova", "Silva", "Kim", "Duarte", "Mensah", "Novak", "Hoffman", "Farouk", "Rossi", "Laurent", "Costa", "Whitman", "Reyes", "Gold", "Aziz", "Burke", "Mori", "Levin", "Okafor", "Asante", "Ferreira", "Ibarra", "Karimi", "Lund", "Vega", "Moreno"];

const GM_HOLDERS: Holder[] = PROPERTIES.map((p) => ({ id: p.gmUserId, name: USERS.find((u) => u.id === p.gmUserId)?.name ?? "", title: "General Manager", property: p.code, role: "General Manager" }));

function buildHolders(): Holder[] {
  const holders: Holder[] = [];
  // GMs plus department heads.
  holders.push(...GM_HOLDERS);
  holders.push({ id: "u-ortiz", name: "Chef J. Ortiz", title: "Executive Chef", property: "NYC-MID", role: "Department Head" });
  holders.push({ id: "u-priya", name: "Priya Raman", title: "AP Manager", property: "NYC-MID", role: "AP Manager" });
  let n = 0;
  for (const p of PROPERTIES) {
    const count = p.rooms > 300 ? 3 : p.rooms > 200 ? 2 : 2;
    for (let i = 0; i < count && holders.length < 42; i++) {
      const title = TITLES[(n + i) % TITLES.length];
      if (p.code === "NYC-MID" && title === "Executive Chef") continue;
      holders.push({ id: `emp-${n + 1}`, name: `${FIRST[n % FIRST.length]} ${LAST[(n * 7) % LAST.length]}`, title, property: p.code, role: "Department Head" });
      n++;
    }
  }
  return holders;
}

export const CARDHOLDERS = buildHolders();

const ALLOWED_BY_TITLE: Record<string, string[]> = {
  "General Manager": CARD_CATEGORIES,
  "Executive Chef": ["Food and beverage", "Beverage", "China, glass and silver", "Cleaning and janitorial"],
  "Executive Housekeeper": ["Cleaning and janitorial", "Guest amenities", "Laundry and linen"],
  "Chief Engineer": ["Maintenance and repairs", "Grounds and landscaping", "Electronics"],
  "Director of Sales": ["Advertising", "Printing and collateral", "Software", "Food and beverage"],
  "F&B Director": ["Food and beverage", "Beverage", "China, glass and silver"],
  "Front Office Manager": ["Office supplies", "Guest amenities", "Electronics", "Software"],
  "AP Manager": ["Office supplies", "Software"],
};

const USED_LAST4 = new Set<string>();
function last4(r: () => number, preferred?: string): string {
  if (preferred && !USED_LAST4.has(preferred)) {
    USED_LAST4.add(preferred);
    return preferred;
  }
  let v = String(rangeInt(r, 1000, 9999));
  while (USED_LAST4.has(v) || v === "4821") v = String(rangeInt(r, 1000, 9999));
  USED_LAST4.add(v);
  return v;
}

function buildCards(): AtmosCard[] {
  const cards: AtmosCard[] = [];
  CARDHOLDERS.forEach((h, i) => {
    const r = mulberry32(600 + i);
    const isGm = h.role === "General Manager";
    // Monthly limits sized to each role's share of its hotel's card budget (design/NUMBERS.md).
    const grand = PROPERTIES.find((p) => p.code === h.property)?.brand === "Hotelify Grand";
    const limit = isGm ? (grand ? 100_000 : 60_000) : h.title === "Executive Chef" || h.title === "F&B Director" ? (grand ? 90_000 : 50_000) : h.title === "Chief Engineer" || h.title === "Executive Housekeeper" ? 40_000 : 25_000;
    cards.push({
      id: `C-${String(i + 1).padStart(2, "0")}`,
      last4: last4(r, h.id === "u-ortiz" ? "4821" : undefined),
      type: "physical",
      nickname: `${h.title} · ${PROPERTIES.find((p) => p.code === h.property)?.name.replace("Hotelify ", "")}`,
      cardholderId: h.id,
      cardholderName: h.name,
      propertyCode: h.property,
      monthlyLimit: limit,
      allowedCategories: ALLOWED_BY_TITLE[h.title] ?? CARD_CATEGORIES,
      status: i === 9 ? "frozen" : i === 31 ? "closed" : "active",
      issuedAt: `2025-${String(rangeInt(r, 1, 12)).padStart(2, "0")}-${String(rangeInt(r, 1, 28)).padStart(2, "0")}`,
    });
  });
  return cards;
}

const PHYSICAL_CARDS: AtmosCard[] = buildCards();

export const TXN_WINDOW_START: ISODate = addDays(TODAY, -89);

// Virtual cards: merchant-locked for subscriptions and ads, or single-use for
// one-off online purchases. Their charges are coded from the card's GL and
// property or allocation; merchants email receipts.
type VccSeed = { id: string; merchant: string; mcc: string; category: string; department: Department; gl: string; owner: PropertyOwner; rule?: "rooms"; frequency: CardFrequency; day: number; amount: (code: PropertyOwner) => number; cap: number; monthly: number; holder: string; type?: CardType; skip?: ISODate[] };

const OPERA = PROPERTIES.filter((p) => PMS_SOFTWARE[p.code] === "Opera Cloud");
const MEWS = PROPERTIES.filter((p) => PMS_SOFTWARE[p.code] === "Mews");
const rooms = (code: PropertyOwner) => PROPERTIES.find((p) => p.code === code)?.rooms ?? 0;
const gmOf = (code: PropertyOwner) => PROPERTIES.find((p) => p.code === code)?.gmUserId ?? "u-priya";
/** Per-property licence fees: Opera Cloud $5.80 and Mews $4.90 per room per month (Midtown has a flat $2,400.00 contract). */
const operaFee = (code: PropertyOwner) => (code === "NYC-MID" ? 2_400 : Math.round(rooms(code) * 5.8 * 100) / 100);
const mewsFee = (code: PropertyOwner) => Math.round(rooms(code) * 4.9 * 100) / 100;
const capAbove = (v: number) => Math.ceil((v * 1.0) / 100) * 100;

const VCC_SEEDS: VccSeed[] = [
  ...OPERA.map((p): VccSeed => ({ id: `VC-OP-${p.code}`, merchant: "Oracle Hospitality", mcc: "5734", category: "Software", department: "its", gl: "6420", owner: p.code, frequency: "monthly", day: 1, amount: operaFee, cap: capAbove(operaFee(p.code)), monthly: capAbove(operaFee(p.code)), holder: gmOf(p.code) })),
  ...MEWS.map((p): VccSeed => ({ id: `VC-MW-${p.code}`, merchant: "Mews Systems", mcc: "5734", category: "Software", department: "its", gl: "6420", owner: p.code, frequency: "monthly", day: 3, amount: mewsFee, cap: capAbove(mewsFee(p.code)), monthly: capAbove(mewsFee(p.code)), holder: gmOf(p.code) })),
  { id: "VC-LIGHTHOUSE", merchant: "Lighthouse", mcc: "7372", category: "Software", department: "sm", gl: "6420", owner: "GROUP", rule: "rooms", frequency: "monthly", day: 7, amount: () => 4_850, cap: 5_000, monthly: 5_000, holder: "u-amanda" },
  { id: "VC-GOOGLE-ADS", merchant: "Google Ads", mcc: "7311", category: "Advertising", department: "sm", gl: "6210", owner: "GROUP", rule: "rooms", frequency: "usage-based", day: 0, amount: () => 0, cap: 5_000, monthly: 18_000, holder: "u-priya" },
  { id: "VC-META-ADS", merchant: "Meta Ads", mcc: "7311", category: "Advertising", department: "sm", gl: "6210", owner: "GROUP", rule: "rooms", frequency: "usage-based", day: 0, amount: () => 0, cap: 2_500, monthly: 9_000, holder: "u-priya" },
  { id: "VC-M365", merchant: "Microsoft 365", mcc: "5734", category: "Software", department: "its", gl: "6420", owner: "GROUP", frequency: "monthly", day: 12, amount: () => 3_960, cap: 4_200, monthly: 4_200, holder: "u-priya" },
  { id: "VC-SLACK", merchant: "Slack", mcc: "5734", category: "Software", department: "its", gl: "6420", owner: "GROUP", frequency: "monthly", day: 15, amount: () => 1_837.5, cap: 2_000, monthly: 2_000, holder: "u-priya" },
  { id: "VC-ADOBE", merchant: "Adobe Creative Cloud", mcc: "5734", category: "Software", department: "its", gl: "6420", owner: "GROUP", frequency: "monthly", day: 20, amount: () => 1_211.4, cap: 1_300, monthly: 1_300, holder: "u-priya" },
  { id: "VC-DOCUSIGN", merchant: "DocuSign", mcc: "5734", category: "Software", department: "its", gl: "6420", owner: "GROUP", frequency: "monthly", day: 22, amount: () => 690, cap: 750, monthly: 750, holder: "u-priya" },
  { id: "VC-ZOOM", merchant: "Zoom", mcc: "5734", category: "Software", department: "its", gl: "6420", owner: "GROUP", frequency: "monthly", day: 8, amount: () => 479.6, cap: 500, monthly: 500, holder: "u-priya", skip: ["2026-10-08"] },
  { id: "VC-CANVA", merchant: "Canva", mcc: "5734", category: "Software", department: "sm", gl: "6420", owner: "GROUP", frequency: "annual", day: 0, amount: () => 3_000, cap: 3_000, monthly: 3_000, holder: "u-priya" },
  { id: "VC-SU-ULINE", merchant: "Uline", mcc: "5113", category: "Cleaning and janitorial", department: "rooms", gl: "5240", owner: "SFO-UNS", frequency: "one-time", day: 0, amount: () => 1_286.4, cap: 1_400, monthly: 1_400, holder: "u-hannah", type: "virtual-single-use" },
  { id: "VC-SU-EVENTBRITE", merchant: "Eventbrite", mcc: "7922", category: "Advertising", department: "sm", gl: "6210", owner: "BOS-HBR", frequency: "one-time", day: 0, amount: () => 0, cap: 750, monthly: 750, holder: "u-theo", type: "virtual-single-use" },
  { id: "VC-SU-BH", merchant: "B&H Photo", mcc: "5732", category: "Electronics", department: "its", gl: "6410", owner: "SEA-PKE", frequency: "one-time", day: 0, amount: () => 0, cap: 1_800, monthly: 1_800, holder: "u-owen", type: "virtual-single-use" },
];

const userName = (id: string) => USERS.find((u) => u.id === id)?.name ?? id;

function monthDay(month: string, day: number): ISODate {
  return `${month}-${String(day).padStart(2, "0")}`;
}

/** The Opera Cloud charge at Midtown on Oct 1 that went over the card's per-charge cap. */
export const OPERA_DECLINE = { cardId: "VC-OP-NYC-MID", date: "2026-10-01", amount: 2_640, reason: "Over per-charge cap of $2,400.00" };

/** Recurring card charges from before the 90-day transaction window, kept for 12-month histories. */
const ARCHIVE: CardTransaction[] = [];
let archiveSeq = 0;
const SUBSCRIPTION_MONTHS = ["2025-11", "2025-12", "2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10"];

function vccCharges(): { cards: AtmosCard[]; txns: CardTransaction[] } {
  const cards: AtmosCard[] = [];
  const txns: CardTransaction[] = [];
  let seq = 6000;
  VCC_SEEDS.forEach((v, i) => {
    const r = mulberry32(12_000 + i * 31);
    const type: CardType = v.type ?? "virtual-recurring";
    const card: AtmosCard = {
      id: v.id,
      last4: last4(r),
      type,
      nickname: v.owner === "GROUP" ? `${v.merchant} · ${v.rule ? "Portfolio" : "Group"}` : `${v.merchant} · ${PROPERTIES.find((p) => p.code === v.owner)!.shortName}`,
      cardholderId: v.holder,
      cardholderName: userName(v.holder),
      propertyCode: v.owner,
      monthlyLimit: v.monthly,
      allowedCategories: [v.category],
      status: "active",
      issuedAt: type === "virtual-single-use" ? addDays(TODAY, -rangeInt(r, 20, 40)) : "2025-11-03",
      expiry: type === "virtual-single-use" ? "12/26" : "11/28",
      merchantLock: { merchantName: v.merchant, mcc: v.mcc },
      perChargeCap: v.cap,
      frequency: v.frequency,
      expectedNextCharge: null,
      allocation: v.rule ? { rule: v.rule } : undefined,
      glAccount: v.gl,
    };
    const charge = (date: ISODate, amount: number, opts: { declineReason?: string } = {}) => {
      const cb = cashBackFor(v.merchant, v.mcc);
      const declined = !!opts.declineReason;
      const archived = date < TXN_WINDOW_START;
      if (!archived) seq++;
      (archived ? ARCHIVE : txns).push({
        id: archived ? `TA-${String(++archiveSeq).padStart(4, "0")}` : `T-${seq}`,
        merchant: v.merchant,
        mcc: v.mcc,
        category: v.category,
        department: v.department,
        glAccount: v.gl,
        amount,
        date,
        time: `0${rangeInt(r, 1, 6)}:${String(rangeInt(r, 0, 59)).padStart(2, "0")}`,
        cardId: card.id,
        cardLast4: card.last4,
        cardholderId: card.cardholderId,
        cardholderName: card.cardholderName,
        propertyCode: v.owner,
        allocationSplits: v.rule ? allocate(amount, v.rule, PROPERTIES) : undefined,
        receiptSource: declined ? undefined : "vendor-email",
        cashBackRate: declined ? 0 : cb.rate,
        cashBack: declined ? 0 : fromCents(Math.round(toCents(amount) * cb.rate)),
        status: declined ? "declined" : diffDays(date, TODAY) <= 1 ? "pending" : "cleared",
        declineReason: opts.declineReason,
        flagged: false,
        receipt: true,
        memo: null,
        receiptRequired: !declined && amount > 75,
        memoRequired: false,
      });
    };
    if (v.frequency === "monthly") {
      for (const m of SUBSCRIPTION_MONTHS) {
        const d = monthDay(m, v.day);
        if (d < card.issuedAt || d > TODAY || v.skip?.includes(d)) continue;
        if (card.id === OPERA_DECLINE.cardId && d === OPERA_DECLINE.date) charge(d, OPERA_DECLINE.amount, { declineReason: OPERA_DECLINE.reason });
        else charge(d, v.amount(v.owner));
      }
      const next = monthDay(TODAY.slice(0, 7), v.day) > TODAY ? monthDay(TODAY.slice(0, 7), v.day) : monthDay("2026-11", v.day);
      card.expectedNextCharge = { date: next, amount: v.amount(v.owner) };
    } else if (v.frequency === "usage-based") {
      // Ad platforms bill each time spend reaches a threshold, up to the card's monthly cap.
      for (let d = addDays(card.issuedAt, rangeInt(r, 0, 4)); d <= TODAY; d = addDays(d, rangeInt(r, 4, 7))) {
        const monthSpent = [...ARCHIVE, ...txns].filter((t) => t.cardId === card.id && t.date.slice(0, 7) === d.slice(0, 7)).reduce((x, t) => x + t.amount, 0);
        const amount = Math.round(Math.min(v.cap * range(r, 0.45, 0.98), v.monthly - monthSpent) * 100) / 100;
        if (amount >= 100) charge(d, amount);
      }
      card.expectedNextCharge = { date: addDays(TODAY, 3), amount: Math.round(v.cap * 0.7) };
    } else if (v.frequency === "annual") {
      charge("2026-03-14", v.amount(v.owner));
      card.expectedNextCharge = { date: "2027-03-14", amount: v.amount(v.owner) };
    } else if (v.amount(v.owner) > 0) {
      charge("2026-09-18", v.amount(v.owner));
      card.status = "locked";
    }
    cards.push(card);
  });
  return { cards, txns };
}

const VCC = vccCharges();
export const VIRTUAL_CARDS: AtmosCard[] = VCC.cards;

/** Merchants a virtual card can be locked to, with their default coding. */
export const KNOWN_MERCHANTS: { name: string; mcc: string; category: string; gl: string }[] = [
  ...new Map([...VCC_SEEDS.map((v) => ({ name: v.merchant, mcc: v.mcc, category: v.category, gl: v.gl })), ...MERCHANTS.map((m) => ({ name: m.name, mcc: m.mcc, category: m.category, gl: m.gl }))].map((m) => [m.name, m])).values(),
].sort((a, b) => a.name.localeCompare(b.name));
export const CARDS: AtmosCard[] = [...PHYSICAL_CARDS, ...VIRTUAL_CARDS];



/** The per-charge limit on physical cards; larger charges wait for GM approval. */
const PER_CHARGE_LIMIT = 5_000;

/** A long-tailed amount in a merchant's range: mostly small tickets, a few large ones. */
function ticket(r: () => number, [lo, hi]: [number, number]): number {
  return Math.round(lo * (hi / lo) ** (r() ** 0.7) * 100) / 100;
}

/** Physical card spend, drawn from each property's card budget by department (lib/seed/budget-plan.ts). Software and advertising go on virtual cards. */
function buildTransactions(): CardTransaction[] {
  const txns: CardTransaction[] = [];
  const usable = PHYSICAL_CARDS.filter((c) => c.status !== "closed").map((c) => ({ ...c, allowedCategories: c.allowedCategories.filter((x) => x !== "Software" && x !== "Advertising") }));
  const days = diffDays(TXN_WINDOW_START, TODAY) + 1;
  const owed = new Map<string, number>();
  const usedThisMonth = new Map<string, number>();
  const pools = new Map<Department, Merchant[]>();
  for (const m of MERCHANTS) if (m.category !== "Software" && m.category !== "Advertising") pools.set(m.department, [...(pools.get(m.department) ?? []), m]);
  let seq = 10_000;
  for (let d = 0; d < days; d++) {
    const date = addDays(TXN_WINDOW_START, d);
    const wd = new Date(`${date}T00:00:00Z`).getUTCDay();
    // Purchases bunch on weekdays: a week's budget lands 1.2× on weekdays and 0.5× on weekends.
    const dayWeight = wd === 0 || wd === 6 ? 0.5 : 1.2;
    const daysAgo = diffDays(date, TODAY);
    for (const p of PROPERTIES) {
      const cards = usable.filter((c) => c.propertyCode === p.code && !(c.status === "frozen" && date > "2026-10-02"));
      for (const dept of PLAN_DEPARTMENTS) {
        const pool = pools.get(dept);
        if (!pool?.length) continue;
        const key = `${p.code}:${dept}`;
        let budget = (owed.get(key) ?? 0) + plannedSpend(p, date, dept).card * dayWeight;
        for (let guard = 0; guard < 60; guard++) {
          const total = pool.reduce((s, m) => s + m.weight, 0);
          let x = rng() * total;
          const m = pool.find((mm) => (x -= mm.weight) <= 0) ?? pool[0];
          const amount = ticket(rng, m.range);
          if (amount > budget) break;
          const monthKey = (c: AtmosCard) => `${c.id}:${date.slice(0, 7)}`;
          const eligible = cards.filter((c) => c.allowedCategories.includes(m.category) && (usedThisMonth.get(monthKey(c)) ?? 0) + amount <= c.monthlyLimit * 0.92);
          const card = eligible.length ? eligible[Math.floor(rng() * eligible.length)] : null;
          if (!card) break;
          budget -= amount;
          usedThisMonth.set(monthKey(card), (usedThisMonth.get(monthKey(card)) ?? 0) + amount);
          const status = daysAgo <= 2 && rng() < 0.7 ? "pending" : "cleared";
          const cb = cashBackFor(m.name, m.mcc);
          const receiptRequired = amount > 75;
          const memoRequired = amount > 500 || m.department === "sm";
          const recent = daysAgo <= 14;
          const receipt = !receiptRequired || !(recent && rng() < 0.02);
          const memo = !memoRequired || rng() > (recent ? 0.03 : 0.005) ? `${m.category} for ${card.nickname.split(" · ")[0].toLowerCase()}` : null;
          const glMissing = recent && rng() < 0.006;
          seq++;
          txns.push({
            id: `T-${seq}`,
            merchant: m.name,
            mcc: m.mcc,
            category: m.category,
            department: m.department,
            glAccount: glMissing ? null : m.gl,
            amount,
            date,
            time: `${String(rangeInt(rng, 6, 21)).padStart(2, "0")}:${String(rangeInt(rng, 0, 59)).padStart(2, "0")}`,
            cardId: card.id,
            cardLast4: card.last4,
            cardholderId: card.cardholderId,
            cardholderName: card.cardholderName,
            propertyCode: card.propertyCode,
            cashBackRate: cb.rate,
            cashBack: fromCents(Math.round(toCents(amount) * cb.rate)),
            status,
            flagged: false,
            receipt,
            memo,
            receiptRequired,
            memoRequired,
          });
        }
        owed.set(key, budget);
      }
    }
  }
  // A few ordinary exceptions, on purpose and nothing more (well under 1% of
  // charges): one merchant double-charge Atmos caught, one charge above the
  // per-charge limit waiting on the GM, and two everyday declines.
  let extra = 90_000;
  const id = () => `T-${++extra}`;
  const recent = txns.filter((t) => t.status === "cleared" && diffDays(t.date, TODAY) <= 30);
  const once = recent[11 % recent.length];
  txns.push({ ...once, id: id(), time: once.time.replace(/:(\d)/, ":5"), flagged: true, flagReason: `Charged twice by the merchant: same amount and day as ${once.id}. Refund requested.` });
  // One large equipment order above the per-charge limit, waiting on the GM.
  const big = [...txns].sort((a, b) => b.amount - a.amount).find((t) => t.status === "cleared" && diffDays(t.date, TODAY) <= 4 && t.department === "pom");
  if (big) {
    big.amount = PER_CHARGE_LIMIT + 860;
    big.cashBack = fromCents(Math.round(toCents(big.amount) * big.cashBackRate));
    big.status = "pending";
    big.flagged = true;
    big.flagReason = `Above the $${PER_CHARGE_LIMIT.toLocaleString("en-US")} per-charge limit on this card · waiting on GM approval`;
  }
  const declined = (t: CardTransaction, reason: string, date: ISODate, time: string): CardTransaction => ({ ...t, id: id(), date, time, status: "declined", declineReason: reason, cashBack: 0, cashBackRate: 0, receipt: true, memo: null, receiptRequired: false, memoRequired: false, flagged: false, flagReason: undefined });
  const frozen = usable.find((c) => c.status === "frozen");
  const lastOnFrozen = frozen && txns.filter((x) => x.cardId === frozen.id).at(-1);
  if (lastOnFrozen) txns.push(declined(lastOnFrozen, "Card frozen", "2026-10-06", "09:14"));
  const blockedOn = usable.find((c) => c.status === "active" && !c.allowedCategories.includes("Electronics") && recent.some((x) => x.cardId === c.id));
  const blockedBase = blockedOn && recent.find((x) => x.cardId === blockedOn.id);
  if (blockedBase) txns.push({ ...declined(blockedBase, "Merchant category blocked on this card", "2026-10-12", "14:41"), merchant: "Best Buy Business", mcc: "5732", category: "Electronics", department: "its", glAccount: "6410", amount: 349.99 });
  // Random purchases that happen to land a month apart would read as
  // recurring; move one of them by a week so only the seeded ones do.
  for (const d of detectRecurring(txns)) {
    const t = d.charges[1];
    t.date = addDays(t.date, t.date > addDays(TODAY, -7) ? -7 : 7);
  }
  return txns.sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
}

/**
 * Recurring charges on physical cards. Nothing marks them as recurring here:
 * lib/logic/recurring-detection.ts finds them from the charges themselves.
 */
type PhysicalRecurringSeed = { merchant: string; mcc: string; category: string; department: Department; gl: string; holder: string; coding?: PropertyOwner; dates: ISODate[]; amounts: number[] };
const monthlyOn = (day: number) => SUBSCRIPTION_MONTHS.map((m) => monthDay(m, day)).filter((d) => d <= TODAY);
const PHYSICAL_RECURRING: PhysicalRecurringSeed[] = [
  { merchant: "Soundtrack Your Brand", mcc: "7372", category: "Software", department: "its", gl: "6420", holder: "u-luis", dates: monthlyOn(5), amounts: [34.99] },
  { merchant: "Costco Business membership", mcc: "5300", category: "Office supplies", department: "ag", gl: "6130", holder: "u-sam", dates: ["2024-09-12", "2025-09-12", "2026-09-12"], amounts: [130] },
  { merchant: "SiriusXM for Business", mcc: "4899", category: "Software", department: "its", gl: "6420", holder: "u-ortiz", dates: monthlyOn(14), amounts: [29.95] },
  { merchant: "LinkedIn Recruiter Lite", mcc: "7361", category: "Software", department: "ag", gl: "6420", holder: "u-priya", coding: "GROUP", dates: monthlyOn(26), amounts: [169.99] },
  { merchant: "Waste Management", mcc: "4214", category: "Maintenance and repairs", department: "utilities", gl: "6340", holder: "u-renee", dates: monthlyOn(28), amounts: [431.2, 512.85, 468.4, 559.1, 402.75, 486.3, 538.6, 447.15, 521.9, 476.45, 589.2, 0] },
];

function physicalRecurringTxns(): CardTransaction[] {
  const txns: CardTransaction[] = [];
  let seq = 7000;
  for (const p of PHYSICAL_RECURRING) {
    const card = PHYSICAL_CARDS.find((c) => c.cardholderId === p.holder && c.status !== "closed")!;
    const cb = cashBackFor(p.merchant, p.mcc);
    p.dates.forEach((date, i) => {
      const amount = p.amounts[i % p.amounts.length];
      if (!amount) return;
      const archived = date < TXN_WINDOW_START;
      const t: CardTransaction = {
        id: archived ? `TA-${String(++archiveSeq).padStart(4, "0")}` : `T-${++seq}`,
        merchant: p.merchant,
        mcc: p.mcc,
        category: p.category,
        department: p.department,
        glAccount: p.gl,
        amount,
        date,
        time: "06:1" + (i % 10),
        cardId: card.id,
        cardLast4: card.last4,
        cardholderId: card.cardholderId,
        cardholderName: card.cardholderName,
        propertyCode: p.coding ?? card.propertyCode,
        cashBackRate: cb.rate,
        cashBack: fromCents(Math.round(toCents(amount) * cb.rate)),
        status: diffDays(date, TODAY) <= 1 ? "pending" : "cleared",
        flagged: false,
        receipt: true,
        memo: null,
        receiptRequired: amount > 75,
        memoRequired: false,
      };
      (archived ? ARCHIVE : txns).push(t);
    });
  }
  return txns;
}

/** Transactions the policy demo and tests rely on (see lib/seed/policy-context.ts). */
function policyDemoTxns(): CardTransaction[] {
  const cardOf = (holder: string) => PHYSICAL_CARDS.find((c) => c.cardholderId === holder && c.status !== "closed")!;
  const make = (id: string, holder: string, merchant: string, mcc: string, category: string, department: Department, gl: string, amount: number, date: ISODate, time: string, receipt: boolean): CardTransaction => {
    const card = cardOf(holder);
    const cb = cashBackFor(merchant, mcc);
    return {
      id,
      merchant,
      mcc,
      category,
      department,
      glAccount: gl,
      amount,
      date,
      time,
      cardId: card.id,
      cardLast4: card.last4,
      cardholderId: card.cardholderId,
      cardholderName: card.cardholderName,
      propertyCode: card.propertyCode,
      cashBackRate: cb.rate,
      cashBack: fromCents(Math.round(toCents(amount) * cb.rate)),
      status: "cleared",
      flagged: false,
      receipt,
      memo: "Recorded for policy review",
      receiptRequired: amount > 75,
      memoRequired: false,
    };
  };
  return [
    make("T-5001", "u-ortiz", "Whole Foods Market", "5411", "Food and beverage", "fnb", "5110", 412.18, "2026-10-16", "10:42", true),
    make("T-5002", "u-luis", "Total Wine & More", "5921", "Beverage", "fnb", "5120", 286.4, "2026-10-14", "15:18", true),
    make("T-5003", "u-dana", "Uber", "4121", "Ground transportation", "ag", "6110", 58.2, "2026-10-13", "06:05", true),
    make("T-5004", "u-hannah", "Marlowe's Steakhouse", "5812", "Meals with guests", "sm", "6210", 412.0, "2026-10-09", "21:30", true),
    make("T-5005", "u-ortiz", "Sysco", "5141", "Food and beverage", "fnb", "5110", 3_980.0, "2026-10-15", "07:55", true),
    make("T-5006", "u-sam", "Amazon gift card", "5999", "Gift cards", "ag", "6130", 200.0, "2026-10-11", "12:20", true),
  ];
}

/**
 * Hotel supplies bought at general-merchandise stores, which earn Everything
 * else until someone asks Atmos to review them for Hotel operations
 * (see lib/seed/tier-requests.ts).
 */
function tierDemoTxns(): CardTransaction[] {
  const housekeepers = CARDHOLDERS.filter((h) => h.title === "Executive Housekeeper");
  const cardOf = (i: number) => PHYSICAL_CARDS.find((c) => c.cardholderId === housekeepers[i % housekeepers.length].id && c.status === "active")!;
  const make = (id: string, i: number, merchant: string, mcc: string, category: string, gl: string, amount: number, date: ISODate, time: string, receipt: boolean, memo: string | null): CardTransaction => {
    const card = cardOf(i);
    const cb = cashBackFor(merchant, mcc);
    return {
      id,
      merchant,
      mcc,
      category,
      department: "rooms",
      glAccount: gl,
      amount,
      date,
      time,
      cardId: card.id,
      cardLast4: card.last4,
      cardholderId: card.cardholderId,
      cardholderName: card.cardholderName,
      propertyCode: card.propertyCode,
      cashBackRate: cb.rate,
      cashBack: fromCents(Math.round(toCents(amount) * cb.rate)),
      status: "cleared",
      flagged: false,
      receipt,
      memo,
      receiptRequired: amount > 75,
      memoRequired: false,
    };
  };
  return [
    make("T-5101", 0, "Amazon Business", "5999", "Laundry and linen", "5230", 638.2, "2026-09-24", "11:05", true, "Bath towels for the fourth-floor refresh"),
    make("T-5102", 1, "Target", "5310", "Guest amenities", "5220", 286.4, "2026-10-08", "16:22", true, "Kids' welcome kits for the weekend"),
    make("T-5103", 2, "Walmart", "5310", "Cleaning and janitorial", "5240", 412.75, "2026-10-03", "09:40", true, "Glass cleaner and microfiber cloths"),
    make("T-5104", 0, "Amazon Business", "5999", "Guest amenities", "5220", 164.9, "2026-10-16", "13:12", false, "Travel-size toothpaste"),
  ];
}

/** A lobby furniture order at Hotelify Airport that would have taken it over its card sub-limit. */
function subLimitDecline(existing: CardTransaction[]): CardTransaction {
  const base = existing.find((t) => t.cardholderId === "u-sam" && t.status !== "declined")!;
  const p = PROPERTIES.find((x) => x.code === base.propertyCode)!;
  const cycle = existing.filter((t) => t.propertyCode === p.code && t.status !== "declined" && t.date >= "2026-10-01" && t.date < "2026-10-15");
  const used = fromCents(cycle.reduce((s, t) => s + toCents(t.amount), 0));
  const company = fromCents(existing.filter((t) => t.status !== "declined" && t.date >= "2026-10-01" && t.date < "2026-10-15").reduce((s, t) => s + toCents(t.amount), 0));
  // A lobby furniture order sized just past what is left of the sub-limit.
  const amount = Math.ceil((CARD_SUB_LIMITS[p.code] - used + 1_480) / 10) * 10;
  const auth = authorizeCardCharge(amount, { name: p.name, used, limit: CARD_SUB_LIMITS[p.code] }, { used: company, limit: CARD_LIMIT });
  return {
    ...base,
    id: "T-5007",
    merchant: "Wayfair Professional",
    mcc: "5712",
    category: "Furniture and fixtures",
    department: "capex",
    glAccount: "1610",
    amount,
    date: "2026-10-15",
    time: "11:24",
    cashBackRate: 0,
    cashBack: 0,
    status: auth.approved ? "cleared" : "declined",
    declineReason: auth.approved ? undefined : auth.reason,
    flagged: false,
    receipt: true,
    memo: null,
    receiptRequired: false,
    memoRequired: false,
  };
}

const BASE_TXNS = [...buildTransactions(), ...policyDemoTxns(), ...VCC.txns, ...physicalRecurringTxns(), ...tierDemoTxns()];
export const CARD_TRANSACTIONS: CardTransaction[] = [...BASE_TXNS, subLimitDecline(BASE_TXNS)].sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));

export const CARD_CHARGE_ARCHIVE: CardTransaction[] = ARCHIVE.sort((a, b) => a.date.localeCompare(b.date));

// ---------- Monthly totals and statements ----------
// Inside the 90-day window every charge is a record. Before it, each
// property's physical card spend is the budget plan's card amount for those
// days (what the generator spends day by day), plus the virtual and
// recurring charges kept in the archive. One table feeds the statements, the
// 13-month charts (lib/seed/spend-history.ts) and cash back year to date, so
// they tie.

export const CARD_HISTORY_MONTHS = ["2025-10", "2025-11", "2025-12", "2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10"];
export type CardMonth = { card: number; cashBack: number; byDepartment: Partial<Record<Department, number>> };

const monthEnd = (m: string) => {
  const [y, mm] = m.split("-").map(Number);
  return new Date(Date.UTC(y, mm, 0)).toISOString().slice(0, 10);
};

function buildCardMonthly(): Record<PropertyOwner, Record<string, CardMonth>> {
  const owners: PropertyOwner[] = [...PROPERTIES.map((p) => p.code), "GROUP"];
  const live = [...CARD_TRANSACTIONS, ...ARCHIVE].filter((t) => t.status !== "declined");
  // Each property's own cash back per dollar on physical cards, from the detailed window.
  const rate = new Map<PropertyOwner, number>();
  const mix = new Map<PropertyOwner, Partial<Record<Department, number>>>();
  for (const o of owners) {
    const own = CARD_TRANSACTIONS.filter((t) => t.status !== "declined" && t.propertyCode === o && t.id.length >= 7 && /^T-\d{5}$/.test(t.id));
    const amt = own.reduce((s, t) => s + t.amount, 0);
    rate.set(o, amt ? own.reduce((s, t) => s + t.cashBack, 0) / amt : 0);
    const dm: Partial<Record<Department, number>> = {};
    for (const t of own) dm[t.department] = (dm[t.department] ?? 0) + t.amount / (amt || 1);
    mix.set(o, dm);
  }
  const out = {} as Record<PropertyOwner, Record<string, CardMonth>>;
  for (const o of owners) {
    out[o] = {};
    const p = PROPERTIES.find((x) => x.code === o);
    for (const m of CARD_HISTORY_MONTHS) {
      const start = `${m}-01`;
      const end = monthEnd(m);
      const recs = live.filter((t) => t.propertyCode === o && t.date >= start && t.date <= end);
      const cents = { card: 0, cb: 0 };
      const dept: Partial<Record<Department, number>> = {};
      for (const t of recs) {
        cents.card += toCents(t.amount);
        cents.cb += toCents(t.cashBack);
        dept[t.department] = (dept[t.department] ?? 0) + toCents(t.amount);
      }
      // Physical card days before the detailed window come from the plan.
      if (p && start < TXN_WINDOW_START) {
        const planEnd = end < TXN_WINDOW_START ? end : addDays(TXN_WINDOW_START, -1);
        const planned = Math.round(plannedRange(p, start, planEnd, PLAN_DEPARTMENTS).card * 100);
        cents.card += planned;
        cents.cb += Math.round(planned * (rate.get(o) ?? 0));
        for (const [d, share] of Object.entries(mix.get(o) ?? {})) dept[d as Department] = (dept[d as Department] ?? 0) + Math.round(planned * (share ?? 0));
      }
      // Department cents carry the rounding so they sum to the month exactly.
      const keys = Object.keys(dept) as Department[];
      const dsum = keys.reduce((s, k) => s + (dept[k] ?? 0), 0);
      if (keys.length && dsum !== cents.card) dept[keys[0]] = (dept[keys[0]] ?? 0) + (cents.card - dsum);
      out[o][m] = { card: fromCents(cents.card), cashBack: fromCents(cents.cb), byDepartment: Object.fromEntries(keys.map((k) => [k, fromCents(dept[k] ?? 0)])) };
    }
  }
  return out;
}

/** Card spend and cash back per owner and month, Oct 2025 – Oct 2026. */
export const CARD_MONTHLY: Record<PropertyOwner, Record<string, CardMonth>> = buildCardMonthly();

export function cardMonthTotal(month: string): { balance: number; cashBack: number } {
  let c = 0;
  let cb = 0;
  for (const o of Object.keys(CARD_MONTHLY) as PropertyOwner[]) {
    c += toCents(CARD_MONTHLY[o][month]?.card ?? 0);
    cb += toCents(CARD_MONTHLY[o][month]?.cashBack ?? 0);
  }
  return { balance: fromCents(c), cashBack: fromCents(cb) };
}

/** Cash back on the Jan–Apr 2026 statements. */
export const CASH_BACK_ARCHIVE_2026 = fromCents(["2026-01", "2026-02", "2026-03", "2026-04"].reduce((s, m) => s + toCents(cardMonthTotal(m).cashBack), 0));

/**
 * Statements per calendar month (lib/logic/statement-dates.ts): closes on the
 * last day, due 21 days later, autopay 3 days before the due date. A
 * statement is paid once its autopay date has passed.
 */
export const CARD_STATEMENTS: CardStatement[] = ["2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10"].map((month) => {
  const sums = cardMonthTotal(month);
  const dueDate = statementDue(month);
  const auto = autopayDate(month);
  const paid = auto <= TODAY;
  return {
    id: `S-${month}`,
    periodStart: statementStart(month),
    periodEnd: statementClose(month),
    balance: sums.balance,
    cashBack: sums.cashBack,
    dueDate,
    status: paid ? "paid" : "due",
    paidDate: paid ? auto : null,
  };
});

/** Statement period currently open. */
export const OPEN_STATEMENT_ID = "S-2026-10";

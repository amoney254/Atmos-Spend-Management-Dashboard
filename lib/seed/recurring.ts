import type { Cadence, CardTransaction, PaymentMethod, PropertyCode, RecurringBill, RecurringCharge, RecurringFrequency, RecurringHistoryEntry, RecurringItem } from "@/lib/types";
import { addDays, type ISODate } from "@/lib/dates";
import { allocate } from "@/lib/logic/allocation";
import { fromCents, toCents } from "@/lib/logic/money";
import { MIN_CHARGES, detectRecurring } from "@/lib/logic/recurring-detection";
import { median, missedChargeOf, nextExpectedDate, priceChangeOf } from "@/lib/logic/recurring";
import { money } from "@/lib/format";
import { CARDS, CARD_CHARGE_ARCHIVE, CARD_TRANSACTIONS, VIRTUAL_CARDS } from "./card";
import { PROPERTIES } from "./properties";
import { STIPENDS, batchIdFor, firstFriday, stipendPayDates, type StipendSeed } from "./stipends";
import { mulberry32, pick, range } from "./rng";
import { VENDORS, glForVendor, departmentOfGl } from "./bills";
import { TODAY } from "./now";

// 40 recurring bills: utilities, contracts and subscriptions. Fixed amounts
// schedule automatically; variable amounts create a draft each period.

const rng = mulberry32(4_040);

type Spec = [vendor: string, property: PropertyCode | "portfolio", cadence: Cadence, day: number, amount: number | null, method?: PaymentMethod];

const SPECS: Spec[] = [
  ["City Power and Light", "NYC-MID", "monthly", 11, null],
  ["Metro Gas Company", "NYC-MID", "monthly", 14, null],
  ["Gotham Waste Services", "NYC-MID", "weekly", 1, 1_240],
  ["Otis Elevator", "NYC-MID", "monthly", 1, 2_450],
  ["Bay State Electric", "BOS-HBR", "monthly", 9, null],
  ["Coastal Linen Co.", "BOS-HBR", "monthly", 15, null],
  ["Lowcountry Power", "CHS-KNG", "monthly", 6, null],
  ["Biscayne Electric", "MIA-RBY", "monthly", 12, null],
  ["Atlantic Water Authority", "MIA-RBY", "monthly", 20, null],
  ["Greenline Grounds", "MIA-RBY", "monthly", 1, 4_250],
  ["Biscayne Pool Service", "MIA-RBY", "monthly", 5, 1_850],
  ["Cumberland Electric Service", "NSH-GUL", "monthly", 8, null],
  ["Lakefront Energy", "ORD-APT", "monthly", 10, null],
  ["Metro Fiber", "ORD-APT", "monthly", 6, 3_860],
  ["Capital City Utilities", "AUS-CON", "monthly", 7, null],
  ["Hill Country Landscapes", "AUS-CON", "monthly", 1, 2_600],
  ["Front Range Power", "DEN-LDO", "monthly", 13, null],
  ["Summit HVAC", "DEN-LDO", "quarterly", 1, 4_800],
  ["Golden Gate Power and Gas", "SFO-UNS", "monthly", 9, null],
  ["Golden Gate Linen", "SFO-UNS", "weekly", 3, 2_180],
  ["Southland Edison", "LAX-DTN", "monthly", 11, null],
  ["Harborline Energy", "SAN-GAS", "monthly", 12, null],
  ["Bayside Plumbing", "SAN-GAS", "quarterly", 15, 1_450],
  ["Puget Light and Power", "SEA-PKE", "monthly", 10, null],
  ["Sound Mechanical", "SEA-PKE", "quarterly", 1, 3_900],
  ["Cintas", "portfolio", "monthly", 4, null],
  ["Ecolab", "portfolio", "monthly", 30, null],
  ["Comcast Business", "portfolio", "monthly", 1, 18_400],
  ["Lockbridge Software", "portfolio", "monthly", 1, 6_250],
  ["Keyless Systems Inc.", "portfolio", "annual", 15, 38_400],
  ["Travelers Insurance", "portfolio", "quarterly", 1, 142_800],
  ["Hospitality Network Partners", "portfolio", "monthly", 1, 9_600],
  ["Orkin Commercial", "portfolio", "monthly", 20, 7_440],
  ["Republic Waste", "portfolio", "monthly", 25, null],
  ["Sojern Media", "portfolio", "monthly", 1, 12_000],
  ["Hollis and Park CPAs", "portfolio", "quarterly", 15, 21_000],
  ["Spectrum Enterprise", "portfolio", "monthly", 3, 4_120],
  ["Schindler Elevator", "portfolio", "monthly", 1, 5_300],
  ["Allied Universal", "portfolio", "monthly", 1, 26_800],
  ["Chubb Commercial", "portfolio", "annual", 1, 96_500, "flexpay60"],
];

function nextRun(cadence: Cadence, day: number): ISODate {
  const y = 2026;
  if (cadence === "weekly") {
    // day 1 = Monday … 7 = Sunday
    let d = addDays(TODAY, 1);
    while (((new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7) + 1 !== day) d = addDays(d, 1);
    return d;
  }
  if (cadence === "monthly") {
    const thisMonth = `${y}-10-${String(Math.min(day, 31)).padStart(2, "0")}`;
    return thisMonth > TODAY ? thisMonth : `${y}-11-${String(Math.min(day, 30)).padStart(2, "0")}`;
  }
  if (cadence === "quarterly") return `2027-01-${String(day).padStart(2, "0")}`;
  return `2027-0${day % 2 === 0 ? 3 : 2}-${String(Math.min(day, 28)).padStart(2, "0")}`;
}

export const RECURRING_BILLS: RecurringBill[] = SPECS.map(([vendorName, property, cadence, day, amount, method], i) => {
  const vendor = VENDORS.find((v) => v.name === vendorName);
  if (!vendor) throw new Error(`Recurring vendor ${vendorName} missing`);
  const gl = vendorName === "Otis Elevator" ? "6530" : glForVendor(vendor);
  return {
    id: `RB-${String(i + 1).padStart(3, "0")}`,
    vendorId: vendor.id,
    propertyCode: property === "portfolio" ? undefined : property,
    allocationRule: property === "portfolio" ? pick(rng, ["occupied-room-nights", "rooms", "headcount"] as const) : undefined,
    department: departmentOfGl(gl),
    glAccount: gl,
    cadence,
    dayOfPeriod: day,
    amountType: amount === null ? "variable" : "fixed",
    amount,
    method: method ?? "ach",
    nextRun: nextRun(cadence, day),
    endDate: range(rng, 0, 1) < 0.25 ? `2027-${String(((i * 5) % 12) + 1).padStart(2, "0")}-01` : null,
    active: i !== 17 && i !== 33,
  };
});

// ---------------------------------------------------------------------------
// Recurring spend outside BillPay (Expenses › Recurring): every recurring
// virtual card, recurring charges detected on physical cards, and stipends.
// Invoice-based recurring vendors stay in BillPay › Recurring Bills above.

const ALL_CARD_CHARGES = [...CARD_CHARGE_ARCHIVE, ...CARD_TRANSACTIONS];

const chargeOf = (t: CardTransaction): RecurringCharge => ({ id: t.id, date: t.date, amount: t.amount, status: t.status, declineReason: t.declineReason, receipt: t.receipt });

function byRooms(amount: number): RecurringItem["allocation"] {
  return { label: "Portfolio · split by rooms", splits: allocate(amount, "rooms", PROPERTIES).map((s) => ({ propertyCode: s.propertyCode, amount: s.amount })) };
}

type ItemBase = Omit<RecurringItem, "typicalAmount" | "amountRange" | "firstChargeDate" | "lastCharge" | "nextExpected" | "chargesLast12Months" | "total12Months" | "priceChange" | "missedCharge">;

/** Fills in the facts derived from an item's charges. */
export function withChargeFacts(base: ItemBase, charges: RecurringCharge[], today: ISODate = TODAY, next?: ISODate): RecurringItem {
  const all = [...charges].sort((a, b) => a.date.localeCompare(b.date));
  const posted = all.filter((c) => c.status !== "declined");
  const last = all[all.length - 1];
  const recent = all.filter((c) => c.date >= addDays(today, -364));
  const recentPosted = recent.filter((c) => c.status !== "declined");
  const typicalAmount = base.amountType === "fixed" ? last.amount : median(recentPosted.map((c) => c.amount));
  const amounts = recentPosted.map((c) => c.amount);
  return {
    ...base,
    typicalAmount,
    amountRange: base.amountType === "variable" && amounts.length ? { low: Math.min(...amounts), high: Math.max(...amounts) } : undefined,
    firstChargeDate: (posted[0] ?? all[0]).date,
    lastCharge: { date: last.date, amount: last.amount },
    nextExpected: { date: next ?? nextExpectedDate(last.date, base.frequency, today), amount: typicalAmount },
    chargesLast12Months: recent,
    total12Months: fromCents(recentPosted.reduce((s, c) => s + toCents(c.amount), 0)),
    priceChange: priceChangeOf(all, base.amountType),
    missedCharge: base.status === "active" ? missedChargeOf(last.date, base.frequency, base.amountType, today) : undefined,
  };
}

const at = (date: ISODate, time = "10:00") => `${date}T${time}:00-04:00`;

function virtualCardItems(): RecurringItem[] {
  return VIRTUAL_CARDS.filter((c) => c.type === "virtual-recurring").map((card) => {
    const merchant = card.merchantLock?.merchantName ?? card.nickname;
    const variable = card.frequency === "usage-based";
    const frequency: RecurringFrequency = variable ? "weekly" : card.frequency === "annual" ? "annual" : "monthly";
    const charges = ALL_CARD_CHARGES.filter((t) => t.cardId === card.id).map(chargeOf);
    const history: RecurringHistoryEntry[] = [{ at: at(card.issuedAt, "09:30"), by: "Priya Raman", text: `Issued virtual card •••• ${card.last4} locked to ${merchant}` }];
    for (const c of charges.filter((x) => x.status === "declined")) history.push({ at: at(c.date, "04:12"), by: "Atmos", text: `${money(c.amount)} charge declined. ${c.declineReason ?? ""}`.trim() });
    const item = withChargeFacts(
      {
        id: `RI-${card.id}`,
        source: "virtual-card",
        name: merchant,
        cardId: card.id,
        cardLast4: card.last4,
        cardholderName: card.cardholderName,
        propertyCode: card.allocation ? undefined : card.propertyCode,
        glAccount: card.glAccount ?? "6420",
        frequency,
        amountType: variable ? "variable" : "fixed",
        status: card.status === "frozen" ? "paused" : "active",
        detected: false,
        history,
      },
      charges
    );
    return card.allocation ? { ...item, allocation: byRooms(item.typicalAmount) } : item;
  });
}

/** Detected items someone already confirmed, from the seed. */
const SEED_CONFIRMATIONS: Record<string, { name: string; at: string }> = {
  "Soundtrack Your Brand": { name: "Priya Raman", at: at("2026-10-03", "10:14") },
  "SiriusXM for Business": { name: "Priya Raman", at: at("2026-09-16", "15:40") },
};

const slug = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Recurring items found on physical cards; `exclude` holds keys marked "Not recurring". */
export function physicalCardItems(transactions: CardTransaction[] = ALL_CARD_CHARGES, exclude?: Set<string>): RecurringItem[] {
  return detectRecurring(transactions, { exclude }).map((d) => {
    const card = CARDS.find((c) => c.id === d.cardId)!;
    const charges = d.charges.map(chargeOf);
    const confirmed = SEED_CONFIRMATIONS[d.merchant];
    const third = d.charges[2];
    const history: RecurringHistoryEntry[] = [{ at: at(third.date, "06:30"), by: "Atmos", text: `Detected from ${MIN_CHARGES} ${d.frequency} charges on •••• ${card.last4}` }];
    if (confirmed) history.push({ at: confirmed.at, by: confirmed.name, text: "Confirmed as recurring" });
    return withChargeFacts(
      {
        id: `RI-${d.cardId}-${slug(d.merchant)}`,
        source: "physical-card",
        name: d.merchant,
        cardId: d.cardId,
        cardLast4: card.last4,
        cardholderName: card.cardholderName,
        propertyCode: d.charges[d.charges.length - 1].propertyCode,
        glAccount: d.charges[d.charges.length - 1].glAccount ?? "",
        frequency: d.frequency,
        amountType: d.amountType,
        status: "active",
        detected: true,
        confirmedBy: confirmed,
        history,
      },
      charges
    );
  });
}

export function stipendItem(s: StipendSeed): RecurringItem {
  const dates = stipendPayDates(s);
  const total = fromCents(toCents(s.perPerson) * s.recipients.length);
  const charges: RecurringCharge[] = dates.map((d) => ({ id: `${batchIdFor(d)}-${s.id}`, date: d, amount: total, status: d < TODAY ? "paid" : "pending", receipt: false }));
  const splits = new Map<PropertyCode, number>();
  for (const r of s.recipients) splits.set(r.propertyCode, (splits.get(r.propertyCode) ?? 0) + toCents(s.perPerson));
  const last = dates[dates.length - 1];
  const item = withChargeFacts(
    {
      id: s.id,
      source: "stipend",
      name: s.name,
      employeeIds: s.recipients.map((r) => r.employeeId),
      perPersonAmount: s.perPerson,
      allocation: { label: "Portfolio · by recipient", splits: [...splits].map(([propertyCode, cents]) => ({ propertyCode, amount: fromCents(cents) })) },
      glAccount: s.glAccount,
      frequency: "monthly",
      amountType: "fixed",
      status: "active",
      detected: false,
      history: [{ at: at(addDays(s.startedOn, -6), "11:05"), by: s.setUpBy, text: `Set up ${s.name.toLowerCase()} at ${money(s.perPerson)} a month for ${s.recipients.length} people, paid by ACH in the first reimbursement batch of each month` }],
    },
    charges,
    TODAY,
    firstFriday(addDays(`${last.slice(0, 7)}-01`, 32))
  );
  return item;
}

export const RECURRING_ITEMS: RecurringItem[] = [...virtualCardItems(), ...physicalCardItems(), ...STIPENDS.map(stipendItem)];

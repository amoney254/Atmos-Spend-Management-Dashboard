import { addDays, type ISODate } from "@/lib/dates";
import { mulberry32, rangeInt } from "./rng";
import { PROPERTIES } from "./properties";
import { USERS } from "./users";
import { CARDHOLDERS } from "./card";
import type { EvidenceSource } from "@/lib/policy/types";

// Context the policy evaluator reads: ADP employee records, groups and
// banquets (with BEOs) from the PMS, property locations, Microsoft 365
// calendar trips, receipt details and prior approvals in Atmos.

export type AdpEmployee = { id: string; name: string; role: string; department: string; homeProperty: string };

const USER_DEPARTMENT: Record<string, string> = {
  "u-amanda": "Finance",
  "u-marcus": "Executive",
  "u-priya": "Finance",
  "u-jordan": "Finance",
  "u-ortiz": "Culinary",
  "u-nina": "Finance",
};
const USER_HOME: Record<string, string> = { "u-amanda": "NYC-MID", "u-marcus": "NYC-MID", "u-priya": "NYC-MID", "u-jordan": "ORD-APT", "u-ortiz": "NYC-MID", "u-nina": "NYC-MID" };
const TITLE_DEPARTMENT: Record<string, string> = {
  "Executive Chef": "Culinary",
  "F&B Director": "F&B",
  "Executive Housekeeper": "Rooms",
  "Front Office Manager": "Rooms",
  "Chief Engineer": "Engineering",
  "Director of Sales": "Sales",
  "General Manager": "Executive",
  "AP Manager": "Finance",
};

export const ADP_EMPLOYEES: Record<string, AdpEmployee> = (() => {
  const out: Record<string, AdpEmployee> = {};
  for (const u of USERS) {
    const home = u.scope === "all" ? USER_HOME[u.id] ?? "NYC-MID" : u.scope[0];
    out[u.id] = { id: u.id, name: u.name, role: u.role, department: USER_DEPARTMENT[u.id] ?? (u.role === "General Manager" ? "Executive" : "Finance"), homeProperty: home };
  }
  for (const h of CARDHOLDERS) if (!out[h.id]) out[h.id] = { id: h.id, name: h.name, role: h.title, department: TITLE_DEPARTMENT[h.title] ?? "Rooms", homeProperty: h.property };
  return out;
})();

export type PlaceLocation = { city: string; state: string; lat: number; lng: number };

export const PROPERTY_LOCATIONS: Record<string, PlaceLocation> = {
  "NYC-MID": { city: "New York", state: "NY", lat: 40.758, lng: -73.985 },
  "BOS-HBR": { city: "Boston", state: "MA", lat: 42.355, lng: -71.05 },
  "CHS-KNG": { city: "Charleston", state: "SC", lat: 32.78, lng: -79.93 },
  "MIA-RBY": { city: "Miami Beach", state: "FL", lat: 25.79, lng: -80.13 },
  "NSH-GUL": { city: "Nashville", state: "TN", lat: 36.152, lng: -86.784 },
  "ORD-APT": { city: "Chicago", state: "IL", lat: 41.974, lng: -87.88 },
  "AUS-CON": { city: "Austin", state: "TX", lat: 30.268, lng: -97.743 },
  "DEN-LDO": { city: "Denver", state: "CO", lat: 39.753, lng: -105.0 },
  "SFO-UNS": { city: "San Francisco", state: "CA", lat: 37.788, lng: -122.408 },
  "LAX-DTN": { city: "Los Angeles", state: "CA", lat: 34.05, lng: -118.25 },
  "SAN-GAS": { city: "San Diego", state: "CA", lat: 32.711, lng: -117.16 },
  "SEA-PKE": { city: "Seattle", state: "WA", lat: 47.61, lng: -122.342 },
};

/** Cities employees travel to that have no Hotelify property. */
export const OTHER_CITIES: Record<string, PlaceLocation> = {
  Houston: { city: "Houston", state: "TX", lat: 29.76, lng: -95.37 },
};

export type GroupEvent = { propertyCode: string; name: string; arrival: ISODate; departure: ISODate; banquet: ISODate | null; barPackage: boolean; source: EvidenceSource };

const GROUP_NAMES = ["Atlas Insurance", "Northwind Robotics", "Bluewater Medical", "Cedar Health", "Pioneer Logistics", "Vantage Software", "Summit Realty", "Harborview Law", "Crescent Media", "Lumen Energy", "Orchid Pharma", "Granite Partners"];

/** Groups and banquets on the books, Jul 15 – Nov 30, with BEO bar packages. */
export const GROUP_EVENTS: GroupEvent[] = (() => {
  const out: GroupEvent[] = [];
  PROPERTIES.forEach((p, i) => {
    const r = mulberry32(3_300 + i * 17);
    const source: EvidenceSource = p.pms === "Opera Cloud" ? "Opera Cloud" : "Mews";
    let d: ISODate = addDays("2026-07-15", rangeInt(r, 0, 8));
    let n = 0;
    while (d < "2026-11-30") {
      const nights = rangeInt(r, 2, 4);
      const departure = addDays(d, nights);
      const banquet = r() < 0.7 ? addDays(d, 1) : null;
      const blackout = p.code === "NYC-MID" && departure >= "2026-10-05" && d <= "2026-10-27";
      if (!blackout) out.push({ propertyCode: p.code, name: GROUP_NAMES[(i * 5 + n) % GROUP_NAMES.length], arrival: d, departure, banquet, barPackage: !!banquet && r() < 0.6, source });
      d = addDays(departure, rangeInt(r, 6, 13));
      n++;
    }
    for (const g of p.groupsOnBooks) {
      out.push({ propertyCode: p.code, name: g.name, arrival: g.arrival, departure: g.departure, banquet: g.banquetEvents > 0 ? addDays(g.arrival, 1) : null, barPackage: g.name === "Meridian Pharma", source });
    }
  });
  // No banquet at Resort Bay has a bar package between Oct 7 and Oct 21.
  for (const g of out) if (g.propertyCode === "MIA-RBY" && g.banquet && g.banquet >= "2026-10-07" && g.banquet <= "2026-10-21") g.barPackage = false;
  return out.sort((a, b) => a.arrival.localeCompare(b.arrival));
})();

export type CalendarTrip = { userId: string; title: string; start: ISODate; end: ISODate; from?: string; to: string; destinationCity: string };

/** 9 of 12 users have connected Microsoft 365. */
export const CALENDAR_CONNECTED = ["u-amanda", "u-marcus", "u-priya", "u-jordan", "u-dana", "u-luis", "u-hannah", "u-theo", "u-renee"];

export const CALENDAR_TRIPS: CalendarTrip[] = [
  { userId: "u-theo", title: "Midtown operations review", start: "2026-10-06", end: "2026-10-06", from: "BOS-HBR", to: "NYC-MID", destinationCity: "New York" },
  { userId: "u-renee", title: "Owners meeting", start: "2026-10-07", end: "2026-10-08", from: "AUS-CON", to: "Houston", destinationCity: "Houston" },
  { userId: "u-hannah", title: "Downtown LA budget review", start: "2026-10-22", end: "2026-10-23", from: "SFO-UNS", to: "LAX-DTN", destinationCity: "Los Angeles" },
  { userId: "u-amanda", title: "Resort Bay site visit", start: "2026-10-26", end: "2026-10-27", from: "NYC-MID", to: "MIA-RBY", destinationCity: "Miami Beach" },
  { userId: "u-dana", title: "Harbourside visit", start: "2026-10-28", end: "2026-10-28", from: "NYC-MID", to: "BOS-HBR", destinationCity: "Boston" },
];

export type ItemDetails = {
  itemizedReceipt?: boolean;
  tip?: number;
  attendees?: string[];
  pickup?: string;
  dropoff?: string;
  giftCard?: boolean;
  destinationCity?: string;
  tripFrom?: string;
  tripTo?: string;
  nights?: number;
  stayedAtHotelify?: boolean;
  homeCommute?: boolean;
};

export const ITEM_DETAILS: Record<string, ItemDetails> = {
  "T-5001": { itemizedReceipt: true },
  "T-5002": { itemizedReceipt: true },
  "T-5003": { pickup: "Hotelify Midtown", dropoff: "JFK Airport" },
  "T-5004": { itemizedReceipt: true, tip: 68.67, attendees: ["Hannah Cho", "Rob Ellis · Bay Area Bakehouse", "Kim Doan · Golden Gate Linen", "Leo Park · Golden Gate Linen"] },
  "T-5005": { itemizedReceipt: true },
  "T-5006": { giftCard: true, itemizedReceipt: true },
  "E-7001": { tripFrom: "BOS-HBR", tripTo: "NYC-MID", destinationCity: "New York" },
  "E-7002": { destinationCity: "Houston", nights: 1, stayedAtHotelify: false },
};

export type PriorApproval = { itemId: string; approverId: string; approverRole: string; at: string };

export const PRIOR_APPROVALS: PriorApproval[] = [{ itemId: "E-7003", approverId: "u-sam", approverRole: "General Manager", at: "2026-09-28T14:10:00-05:00" }];

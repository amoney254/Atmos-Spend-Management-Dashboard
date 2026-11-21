import { USERS } from "./users";
import { CARDHOLDERS } from "./card";
import { teamForTitle, teamName } from "./teams";

// Context the policy evaluator reads, all from Atmos: the team directory
// (Settings › Departments), property locations, receipt details and prior
// approvals. Atmos connects only to the accounting system, bank accounts and
// messaging, so nothing here comes from a PMS, payroll or calendar.

export type DirectoryPerson = { id: string; name: string; role: string; department: string; homeProperty: string };

const USER_HOME: Record<string, string> = { "u-amanda": "NYC-MID", "u-marcus": "NYC-MID", "u-priya": "NYC-MID", "u-jordan": "ORD-APT", "u-ortiz": "NYC-MID", "u-nina": "NYC-MID" };

/** Everyone with a card or a login, with their team (department) and home property. */
export const TEAM_DIRECTORY: Record<string, DirectoryPerson> = (() => {
  const out: Record<string, DirectoryPerson> = {};
  for (const u of USERS) {
    const home = u.scope === "all" ? USER_HOME[u.id] ?? "NYC-MID" : u.scope[0];
    out[u.id] = { id: u.id, name: u.name, role: u.role, department: teamName(teamForTitle(u.title)), homeProperty: home };
  }
  for (const h of CARDHOLDERS) {
    const team = teamName(teamForTitle(h.title));
    if (!out[h.id]) out[h.id] = { id: h.id, name: h.name, role: h.title, department: team, homeProperty: h.property };
    else out[h.id].department = team;
  }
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

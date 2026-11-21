import type { Department, Outlet, Property, PropertyCode } from "@/lib/types";
import { mulberry32, range, rangeInt } from "./rng";

/** Nights completed in October as of SEED_NOW (Oct 1–18). */
export const DAYS_ELAPSED_MTD = 18;

/** The last month closed in Sage Intacct, so the last month with occupancy statistics. */
export const LAST_CLOSED_MONTH = "2026-09";

type Base = Pick<Property, "code" | "name" | "city" | "state" | "region" | "brand" | "rooms" | "gmUserId"> & { pms: "Opera Cloud" | "Mews" };

const BASE: Base[] = [
  { code: "NYC-MID", name: "Hotelify Midtown", city: "New York", state: "NY", region: "Northeast", brand: "Hotelify Grand", rooms: 412, pms: "Opera Cloud", gmUserId: "u-dana" },
  { code: "BOS-HBR", name: "Hotelify Harbourside", city: "Boston", state: "MA", region: "Northeast", brand: "Hotelify Select", rooms: 286, pms: "Opera Cloud", gmUserId: "u-theo" },
  { code: "CHS-KNG", name: "Hotelify King Street", city: "Charleston", state: "SC", region: "Southeast", brand: "Hotelify Select", rooms: 164, pms: "Mews", gmUserId: "u-claire" },
  { code: "MIA-RBY", name: "Hotelify Resort Bay", city: "Miami Beach", state: "FL", region: "Southeast", brand: "Hotelify Grand", rooms: 448, pms: "Opera Cloud", gmUserId: "u-luis" },
  { code: "NSH-GUL", name: "Hotelify The Gulch", city: "Nashville", state: "TN", region: "Southeast", brand: "Hotelify Express", rooms: 198, pms: "Mews", gmUserId: "u-wes" },
  { code: "ORD-APT", name: "Hotelify Airport", city: "Chicago", state: "IL", region: "Midwest", brand: "Hotelify Express", rooms: 214, pms: "Opera Cloud", gmUserId: "u-sam" },
  { code: "AUS-CON", name: "Hotelify Congress Avenue", city: "Austin", state: "TX", region: "Southwest", brand: "Hotelify Select", rooms: 232, pms: "Mews", gmUserId: "u-renee" },
  { code: "DEN-LDO", name: "Hotelify LoDo", city: "Denver", state: "CO", region: "West", brand: "Hotelify Express", rooms: 176, pms: "Mews", gmUserId: "u-maya" },
  { code: "SFO-UNS", name: "Hotelify Union Square", city: "San Francisco", state: "CA", region: "West", brand: "Hotelify Grand", rooms: 356, pms: "Opera Cloud", gmUserId: "u-hannah" },
  { code: "LAX-DTN", name: "Hotelify Downtown LA", city: "Los Angeles", state: "CA", region: "West", brand: "Hotelify Select", rooms: 268, pms: "Opera Cloud", gmUserId: "u-andre" },
  { code: "SAN-GAS", name: "Hotelify Gaslamp", city: "San Diego", state: "CA", region: "West", brand: "Hotelify Express", rooms: 190, pms: "Mews", gmUserId: "u-tessa" },
  { code: "SEA-PKE", name: "Hotelify Pike Place", city: "Seattle", state: "WA", region: "West", brand: "Hotelify Select", rooms: 224, pms: "Opera Cloud", gmUserId: "u-owen" },
];

const OUTLET_NAMES: Record<PropertyCode, string[]> = {
  "NYC-MID": ["Lobby Kitchen", "Rooftop Bar", "In-room dining"],
  "BOS-HBR": ["Harbor Grill", "Lobby Bar"],
  "CHS-KNG": ["King Street Kitchen"],
  "MIA-RBY": ["Bay Terrace", "Pool Bar", "Banquets"],
  "NSH-GUL": ["Gulch Market"],
  "ORD-APT": ["Runway Cafe", "Lobby Bar"],
  "AUS-CON": ["Congress Kitchen", "Rooftop Bar"],
  "DEN-LDO": ["LoDo Tap Room"],
  "SFO-UNS": ["Union Brasserie", "Lobby Bar", "Banquets"],
  "LAX-DTN": ["Downtown Kitchen", "Pool Deck"],
  "SAN-GAS": ["Gaslamp Cafe"],
  "SEA-PKE": ["Market Kitchen", "Lobby Bar"],
};

const GROUP_NAMES = ["Atlas Insurance", "Northwind Robotics", "Bluewater Medical", "Cedar Health Summit", "Pioneer Logistics", "Vantage Software", "Summit Realty", "Keystone Bank", "Harborview Law", "Crescent Media"];

/**
 * Budgeted non-payroll operating cost per occupied room, by brand and USALI
 * department (design/NUMBERS.md): 26% of revenue per occupied room (Grand
 * $395, Select $290, Express $205), split by each brand's department mix.
 * Each property's budget is this ±5%.
 */
export const BUDGET_PER_OCC_ROOM: Record<Property["brand"], Partial<Record<Department, number>>> = {
  "Hotelify Grand": { fnb: 38.5, rooms: 15.4, utilities: 12.3, pom: 10.3, ag: 12.3, sm: 8.2, its: 4.1, nonop: 1.5 },
  "Hotelify Select": { fnb: 28.3, rooms: 11.3, utilities: 9.0, pom: 7.5, ag: 9.0, sm: 6.0, its: 3.0, nonop: 1.1 },
  "Hotelify Express": { fnb: 5.3, rooms: 16.0, utilities: 9.6, pom: 7.5, ag: 7.5, sm: 4.8, its: 2.7 },
};

/**
 * Occupancy by month relative to October, by market (Jan … Dec). Miami Beach
 * peaks in winter; Seattle, Boston, Chicago, Denver and San Francisco in
 * summer; Charleston, Nashville and Austin in spring and fall; New York in
 * the fall and December.
 */
export const SEASON_CURVE: Record<PropertyCode, number[]> = {
  "NYC-MID": [-12, -10, -5, -1, 1, 0, -2, -3, 2, 0, 1, 3],
  "BOS-HBR": [-14, -11, -7, -3, 2, 6, 8, 8, 4, 0, -6, -10],
  "CHS-KNG": [-10, -6, 2, 5, 6, 3, 1, -3, -2, 0, -4, -8],
  "MIA-RBY": [8, 10, 9, 3, -4, -8, -7, -10, -14, 0, 2, 6],
  "NSH-GUL": [-12, -8, -2, 3, 5, 4, 3, 1, 1, 0, -3, -6],
  "ORD-APT": [-10, -8, -4, -1, 3, 6, 7, 6, 3, 0, -5, -9],
  "AUS-CON": [-6, -2, 6, 3, 2, -1, -3, -4, -3, 0, -2, -7],
  "DEN-LDO": [-9, -6, -3, -5, 1, 7, 9, 8, 4, 0, -6, -7],
  "SFO-UNS": [-10, -7, -3, 0, 2, 5, 6, 6, 4, 0, -4, -9],
  "LAX-DTN": [-5, -3, 0, 1, 2, 4, 6, 6, 1, 0, -3, -4],
  "SAN-GAS": [-6, -3, 1, 2, 4, 7, 9, 9, 2, 0, -4, -5],
  "SEA-PKE": [-12, -9, -5, -2, 3, 8, 10, 10, 5, 0, -7, -9],
};

/**
 * October business pace per property (percent). Seed-only: it shapes the
 * seeded bank deposits and October revenue booked in Sage Intacct. Atmos
 * shows no October occupancy, because it isn't connected to a PMS.
 */
export const OCTOBER_PACE_SEED = {} as Record<PropertyCode, number>;

function buildProperty(base: Base, i: number): Property {
  const rng = mulberry32(7100 + i * 37);
  const isGrand = base.brand === "Hotelify Grand";
  const isExpress = base.brand === "Hotelify Express";

  const typical = Math.round(range(rng, 74, 86) * 10) / 10;
  const occupancyMtd = Math.round((typical + range(rng, -4, 3)) * 10) / 10;
  const occupancyNext7 = base.code === "NYC-MID" ? 94.2 : Math.round((typical + range(rng, -6, 8)) * 10) / 10;
  const lastYear = Math.round((occupancyMtd + range(rng, -5, 4)) * 10) / 10;
  const occupiedRoomNightsMtd = Math.round(base.rooms * (occupancyMtd / 100) * DAYS_ELAPSED_MTD);

  const perRoomBase = isGrand ? range(rng, 135, 155) : isExpress ? range(rng, 92, 110) : range(rng, 112, 132);
  const revenueOnBooksByWeek = Array.from({ length: 13 }, (_, w) => {
    // Near weeks are more fully booked; pace thins out further out.
    const pace = 1 - w * 0.018 + range(rng, -0.05, 0.05);
    const perRoom = Math.min(160, Math.max(90, perRoomBase * pace));
    return Math.round(base.rooms * perRoom * 7);
  });

  // Draws kept so the rest of the seed stays the same; Atmos has no PMS, so no groups are kept.
  const groupsOnBooks: Record<string, unknown>[] = [];
  if (base.code === "NYC-MID") {
    groupsOnBooks.push({ name: "Meridian Pharma", roomsPerNight: 140, arrival: "2026-10-22", departure: "2026-10-25", banquetEvents: 3, banquetCovers: 420 });
    groupsOnBooks.push({ name: "Keystone Bank", roomsPerNight: 38, arrival: "2026-10-28", departure: "2026-10-30", banquetEvents: 1, banquetCovers: 90 });
  } else {
    const n = rangeInt(rng, 0, 2);
    for (let g = 0; g < n; g++) {
      const startOffset = rangeInt(rng, 2, 26);
      const nights = rangeInt(rng, 2, 4);
      const arrival = new Date(Date.UTC(2026, 9, 19 + startOffset));
      const departure = new Date(Date.UTC(2026, 9, 19 + startOffset + nights));
      const roomsPerNight = Math.round(base.rooms * range(rng, 0.08, 0.28));
      const banquetEvents = rangeInt(rng, 0, 2);
      groupsOnBooks.push({
        name: GROUP_NAMES[(i * 3 + g) % GROUP_NAMES.length],
        roomsPerNight,
        arrival: arrival.toISOString().slice(0, 10),
        departure: departure.toISOString().slice(0, 10),
        banquetEvents,
        banquetCovers: banquetEvents * rangeInt(rng, 60, 160),
      });
    }
  }

  const outlets: (Outlet & { coversLast14Days: number })[] = OUTLET_NAMES[base.code].map((name, o) => ({
    id: `${base.code}-${o + 1}`,
    name,
    coversLast14Days: Math.round(base.rooms * range(rng, 2.4, 4.8) * (o === 0 ? 1 : 0.45)),
  }));
  if (base.code === "NYC-MID") outlets[0].coversLast14Days = 4_862;

  const headcount = Math.round(base.rooms * (isGrand ? range(rng, 0.62, 0.72) : isExpress ? range(rng, 0.26, 0.34) : range(rng, 0.4, 0.5)));
  // Cash now comes from the bank's virtual accounts (lib/seed/banking.ts); this draw keeps the seed sequence stable.
  range(rng, 2_100, 3_400);
  const budgetCostPerOccupiedRoom: Partial<Record<Department, number>> = {};
  const drift = range(rng, 0.95, 1.05);
  for (const [dept, v] of Object.entries(BUDGET_PER_OCC_ROOM[base.brand]) as [Department, number][]) {
    budgetCostPerOccupiedRoom[dept] = Math.round(v * drift * range(rng, 0.98, 1.02) * 100) / 100;
  }

  const occupancyByMonth: Record<string, number> = {};
  SEASON_CURVE[base.code].slice(0, 9).forEach((delta, m) => {
    occupancyByMonth[`2026-${String(m + 1).padStart(2, "0")}`] = Math.round(Math.max(48, Math.min(97, typical + delta + range(rng, -2, 2))) * 10) / 10;
  });

  rangeInt(rng, 0, isGrand ? 9 : 4);
  OCTOBER_PACE_SEED[base.code] = occupancyMtd;
  void occupancyNext7;
  void occupiedRoomNightsMtd;
  void revenueOnBooksByWeek;
  void groupsOnBooks;
  const { pms: _pms, ...rest } = base;
  void _pms;

  return {
    ...rest,
    occupancyByMonth,
    shortName: base.name.replace("Hotelify ", ""),
    typicalOccupancyOctober: typical,
    occupancySameMonthLastYear: lastYear,
    occupiedRoomNightsClosedMonth: Math.round((base.rooms * (occupancyByMonth[LAST_CLOSED_MONTH] / 100)) * 30),
    outlets: outlets.map(({ id, name }) => ({ id, name })),
    headcount,
    budgetCostPerOccupiedRoom,
  };
}

export const PROPERTIES: Property[] = BASE.map(buildProperty);

/** The PMS software each property subscribes to. Only spend: Atmos sees these as card charges, it isn't connected to them. */
export const PMS_SOFTWARE: Record<PropertyCode, "Opera Cloud" | "Mews"> = Object.fromEntries(BASE.map((b) => [b.code, b.pms])) as Record<PropertyCode, "Opera Cloud" | "Mews">;

export const PROPERTY_CODES: PropertyCode[] = PROPERTIES.map((p) => p.code);

export const REGIONS = ["Northeast", "Southeast", "Midwest", "Southwest", "West"] as const;

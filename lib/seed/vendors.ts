import type { Department, DocStatus, NetTerms, PaymentMethod, PropertyCode, Vendor } from "@/lib/types";
import { mulberry32, pick, rangeInt } from "./rng";
import { PROPERTIES } from "./properties";

// 140 vendors: 120 active, 20 inactive (plus whichever are pending approval).
// No OTAs or channel managers — BillPay is payables only.

type VendorSeed = { name: string; category: Department; city: string; state: string; national?: boolean; terms?: NetTerms; method?: PaymentMethod };

const REQUIRED: VendorSeed[] = [
  { name: "Sysco", category: "fnb", city: "Houston", state: "TX", national: true, terms: "Net 10" },
  { name: "US Foods", category: "fnb", city: "Rosemont", state: "IL", national: true, terms: "Net 10" },
  { name: "Coastal Linen Co.", category: "rooms", city: "Boston", state: "MA", terms: "Net 15" },
  { name: "Ecolab", category: "rooms", city: "Saint Paul", state: "MN", national: true, terms: "Net 30" },
  { name: "Otis Elevator", category: "pom", city: "Farmington", state: "CT", national: true, terms: "Net 30" },
  { name: "City Power and Light", category: "utilities", city: "New York", state: "NY", terms: "Net 15" },
  { name: "Cintas", category: "ag", city: "Cincinnati", state: "OH", national: true, terms: "Net 30" },
  { name: "Greenline Grounds", category: "pom", city: "Miami", state: "FL", terms: "Net 30" },
  { name: "Metro Fiber", category: "its", city: "Chicago", state: "IL", terms: "Net 30" },
  { name: "Lather and Co. Amenities", category: "rooms", city: "San Francisco", state: "CA", national: true, terms: "Net 30" },
  { name: "Gotham Waste Services", category: "utilities", city: "New York", state: "NY", terms: "Net 15" },
  { name: "Summit HVAC", category: "pom", city: "Denver", state: "CO", terms: "Net 30" },
  { name: "Harbor Printing", category: "sm", city: "Boston", state: "MA", terms: "Net 15" },
  { name: "Bayside Plumbing", category: "pom", city: "San Diego", state: "CA", terms: "Net 15" },
];

const MORE: VendorSeed[] = [
  // Food and Beverage
  { name: "Gordon Food Service", category: "fnb", city: "Wyoming", state: "MI", national: true },
  { name: "Restaurant Depot", category: "fnb", city: "College Point", state: "NY", national: true },
  { name: "Chef's Warehouse", category: "fnb", city: "Ridgefield", state: "CT", national: true },
  { name: "Southern Glazer's Wine and Spirits", category: "fnb", city: "Miami", state: "FL", national: true },
  { name: "Republic National Distributing", category: "fnb", city: "Deerfield Beach", state: "FL", national: true },
  { name: "Breakwater Seafood", category: "fnb", city: "Boston", state: "MA" },
  { name: "Hudson Valley Produce", category: "fnb", city: "Newburgh", state: "NY" },
  { name: "Lowcountry Provisions", category: "fnb", city: "Charleston", state: "SC" },
  { name: "Bay Area Bakehouse", category: "fnb", city: "Oakland", state: "CA" },
  { name: "Pike Street Coffee Roasters", category: "fnb", city: "Seattle", state: "WA" },
  { name: "Lone Star Meats", category: "fnb", city: "Austin", state: "TX" },
  { name: "Front Range Dairy", category: "fnb", city: "Denver", state: "CO" },
  { name: "Music City Beverage", category: "fnb", city: "Nashville", state: "TN" },
  { name: "Pacific Coast Fish Co.", category: "fnb", city: "San Diego", state: "CA" },
  { name: "Windy City Bread", category: "fnb", city: "Chicago", state: "IL" },
  { name: "Golden State Wines", category: "fnb", city: "Napa", state: "CA" },
  { name: "Atlantic Ice and Beverage", category: "fnb", city: "Miami", state: "FL" },
  { name: "Steelite Tabletop", category: "fnb", city: "Pittsburgh", state: "PA", national: true },
  { name: "Libbey Foodservice", category: "fnb", city: "Toledo", state: "OH", national: true },
  { name: "Hood and Duct Pros", category: "fnb", city: "Newark", state: "NJ" },
  { name: "Mahoney Grease Services", category: "fnb", city: "Los Angeles", state: "CA" },
  { name: "Coastal Coffee Service", category: "fnb", city: "Fort Lauderdale", state: "FL" },
  { name: "Sunbelt Produce", category: "fnb", city: "Atlanta", state: "GA", national: true },
  { name: "Cascade Seafood", category: "fnb", city: "Seattle", state: "WA" },
  { name: "Heartland Poultry", category: "fnb", city: "Chicago", state: "IL" },
  // Rooms
  { name: "Standard Textile", category: "rooms", city: "Cincinnati", state: "OH", national: true },
  { name: "Harbor Laundry Services", category: "rooms", city: "Miami", state: "FL" },
  { name: "Golden Gate Linen", category: "rooms", city: "San Francisco", state: "CA" },
  { name: "Emerald City Linen", category: "rooms", city: "Seattle", state: "WA" },
  { name: "Lone Star Linen", category: "rooms", city: "Austin", state: "TX" },
  { name: "Rocky Mountain Laundry", category: "rooms", city: "Denver", state: "CO" },
  { name: "Gaslamp Linen Supply", category: "rooms", city: "San Diego", state: "CA" },
  { name: "Lakeshore Linen", category: "rooms", city: "Chicago", state: "IL" },
  { name: "Guest Supply", category: "rooms", city: "Monmouth Junction", state: "NJ", national: true },
  { name: "Hotel Amenity Partners", category: "rooms", city: "Los Angeles", state: "CA", national: true },
  { name: "Diversey", category: "rooms", city: "Fort Mill", state: "SC", national: true },
  { name: "Uline", category: "rooms", city: "Pleasant Prairie", state: "WI", national: true },
  { name: "Brightway Housekeeping", category: "rooms", city: "New York", state: "NY" },
  { name: "Sunrise Contract Cleaning", category: "rooms", city: "Miami Beach", state: "FL" },
  { name: "Pacific Room Services", category: "rooms", city: "Los Angeles", state: "CA" },
  { name: "Charleston Mattress Works", category: "rooms", city: "Charleston", state: "SC" },
  // Administrative and General
  { name: "Hollis and Park CPAs", category: "ag", city: "New York", state: "NY" },
  { name: "Marlowe Legal Group", category: "ag", city: "Boston", state: "MA" },
  { name: "Staples Business Advantage", category: "ag", city: "Framingham", state: "MA", national: true },
  { name: "Aramark Uniform Services", category: "ag", city: "Burbank", state: "CA", national: true },
  { name: "UniFirst", category: "ag", city: "Wilmington", state: "MA", national: true },
  { name: "ODP Business Solutions", category: "ag", city: "Boca Raton", state: "FL", national: true },
  { name: "Brinks Cash Services", category: "ag", city: "Richmond", state: "VA", national: true },
  { name: "Keystone Security Group", category: "ag", city: "Philadelphia", state: "PA" },
  { name: "Allied Universal", category: "ag", city: "Santa Ana", state: "CA", national: true },
  { name: "Clearview Document Shredding", category: "ag", city: "Chicago", state: "IL" },
  { name: "Westbrook Consulting", category: "ag", city: "Denver", state: "CO" },
  { name: "Pinnacle Staffing", category: "ag", city: "Austin", state: "TX" },
  // Sales and Marketing
  { name: "Northbeam Digital", category: "sm", city: "New York", state: "NY" },
  { name: "Sojern Media", category: "sm", city: "Omaha", state: "NE", national: true },
  { name: "Blue Harbor Creative", category: "sm", city: "Miami", state: "FL" },
  { name: "Mission Print Shop", category: "sm", city: "San Francisco", state: "CA" },
  { name: "Lone Star Signs", category: "sm", city: "Austin", state: "TX" },
  { name: "Brightline PR", category: "sm", city: "Los Angeles", state: "CA" },
  { name: "Keycard Graphics", category: "sm", city: "Nashville", state: "TN", national: true },
  // Utilities
  { name: "Bay State Electric", category: "utilities", city: "Boston", state: "MA" },
  { name: "Lowcountry Power", category: "utilities", city: "Charleston", state: "SC" },
  { name: "Biscayne Electric", category: "utilities", city: "Miami", state: "FL" },
  { name: "Cumberland Electric Service", category: "utilities", city: "Nashville", state: "TN" },
  { name: "Lakefront Energy", category: "utilities", city: "Chicago", state: "IL" },
  { name: "Capital City Utilities", category: "utilities", city: "Austin", state: "TX" },
  { name: "Front Range Power", category: "utilities", city: "Denver", state: "CO" },
  { name: "Golden Gate Power and Gas", category: "utilities", city: "San Francisco", state: "CA" },
  { name: "Southland Edison", category: "utilities", city: "Los Angeles", state: "CA" },
  { name: "Harborline Energy", category: "utilities", city: "San Diego", state: "CA" },
  { name: "Puget Light and Power", category: "utilities", city: "Seattle", state: "WA" },
  { name: "Metro Gas Company", category: "utilities", city: "New York", state: "NY" },
  { name: "Atlantic Water Authority", category: "utilities", city: "Miami Beach", state: "FL" },
  { name: "Republic Waste", category: "utilities", city: "Phoenix", state: "AZ", national: true },
  // Information and Telecommunications Systems
  { name: "Comcast Business", category: "its", city: "Philadelphia", state: "PA", national: true },
  { name: "Spectrum Enterprise", category: "its", city: "Stamford", state: "CT", national: true },
  { name: "Hospitality Network Partners", category: "its", city: "Dallas", state: "TX", national: true },
  { name: "Wavefront Wi-Fi", category: "its", city: "San Diego", state: "CA", national: true },
  { name: "Lockbridge Software", category: "its", city: "Austin", state: "TX", national: true },
  { name: "Keyless Systems Inc.", category: "its", city: "Seattle", state: "WA", national: true },
  { name: "Clearpath Telecom", category: "its", city: "Atlanta", state: "GA", national: true },
  // Property Operations and Maintenance
  { name: "Schindler Elevator", category: "pom", city: "Morristown", state: "NJ", national: true },
  { name: "TK Elevator", category: "pom", city: "Atlanta", state: "GA", national: true },
  { name: "Carrier Commercial Service", category: "pom", city: "Palm Beach Gardens", state: "FL", national: true },
  { name: "Trane Building Services", category: "pom", city: "Davidson", state: "NC", national: true },
  { name: "Orkin Commercial", category: "pom", city: "Atlanta", state: "GA", national: true },
  { name: "Rollins Pest Solutions", category: "pom", city: "Atlanta", state: "GA", national: true },
  { name: "Liberty Fire Protection", category: "pom", city: "Boston", state: "MA" },
  { name: "Brooklyn Electrical Contractors", category: "pom", city: "Brooklyn", state: "NY" },
  { name: "Palmetto Roofing", category: "pom", city: "Charleston", state: "SC" },
  { name: "Biscayne Pool Service", category: "pom", city: "Miami Beach", state: "FL" },
  { name: "Music Row Mechanical", category: "pom", city: "Nashville", state: "TN" },
  { name: "Windy City Plumbing", category: "pom", city: "Chicago", state: "IL" },
  { name: "Hill Country Landscapes", category: "pom", city: "Austin", state: "TX" },
  { name: "Mile High Electric", category: "pom", city: "Denver", state: "CO" },
  { name: "Sound Mechanical", category: "pom", city: "Seattle", state: "WA" },
  { name: "Grainger", category: "pom", city: "Lake Forest", state: "IL", national: true },
  { name: "Home Depot Pro", category: "pom", city: "Atlanta", state: "GA", national: true },
  // Non-operating
  { name: "Travelers Insurance", category: "nonop", city: "Hartford", state: "CT", national: true },
  { name: "Chubb Commercial", category: "nonop", city: "Warren", state: "NJ", national: true },
  { name: "NYC Department of Finance", category: "nonop", city: "New York", state: "NY" },
  { name: "Miami-Dade Tax Collector", category: "nonop", city: "Miami", state: "FL" },
  // Capital expenditures
  { name: "Turner Hospitality Interiors", category: "capex", city: "New York", state: "NY", national: true },
  { name: "Serta Simmons Hospitality", category: "capex", city: "Doraville", state: "GA", national: true },
  { name: "Westmark Contractors", category: "capex", city: "Chicago", state: "IL", national: true },
  { name: "Pacific Casegoods", category: "capex", city: "Los Angeles", state: "CA", national: true },
  { name: "Sunline Window Systems", category: "capex", city: "Miami", state: "FL" },
  { name: "Brightwork Lighting", category: "capex", city: "Seattle", state: "WA", national: true },
  // Inactive tail (still in the vendor list, no recent bills)
  { name: "Old Bay Linen Service", category: "rooms", city: "Baltimore", state: "MD" },
  { name: "Riverside Produce Co.", category: "fnb", city: "Riverside", state: "CA" },
  { name: "Northgate Office Supply", category: "ag", city: "Seattle", state: "WA" },
  { name: "Copperline Telecom", category: "its", city: "Phoenix", state: "AZ" },
  { name: "Starlite Signs", category: "sm", city: "Las Vegas", state: "NV" },
  { name: "Hudson Pest Control", category: "pom", city: "Jersey City", state: "NJ" },
  { name: "Crescent City Seafood", category: "fnb", city: "New Orleans", state: "LA" },
  { name: "Summit Office Furniture", category: "capex", city: "Denver", state: "CO" },
  { name: "Bluegrass Uniforms", category: "ag", city: "Louisville", state: "KY" },
  { name: "Delta Water Services", category: "utilities", city: "Memphis", state: "TN" },
  { name: "Ironwood Landscaping", category: "pom", city: "Scottsdale", state: "AZ" },
  { name: "Lakeview Bakery", category: "fnb", city: "Chicago", state: "IL" },
  { name: "Granite State Linens", category: "rooms", city: "Manchester", state: "NH" },
  { name: "Pinecrest Printing", category: "sm", city: "Portland", state: "OR" },
  { name: "Redwood IT Services", category: "its", city: "Sacramento", state: "CA" },
  { name: "Gulf Coast Chemicals", category: "rooms", city: "Tampa", state: "FL" },
  { name: "Mesa Mechanical", category: "pom", city: "Mesa", state: "AZ" },
  { name: "Prairie Dairy", category: "fnb", city: "Omaha", state: "NE" },
];

/** Vendor pending approval as a new vendor (Vendors for Approval). */
export const NEW_VENDOR_PENDING = "Pinnacle Pest Control";

const ALL: VendorSeed[] = [...REQUIRED, ...MORE, { name: NEW_VENDOR_PENDING, category: "pom", city: "Atlanta", state: "GA", national: true, terms: "Net 30" }];

const INACTIVE_START = REQUIRED.length + MORE.length - 20;

const BANKS = ["JPMorgan Chase", "Bank of America", "Wells Fargo", "Citibank", "U.S. Bank", "PNC Bank", "Truist", "TD Bank", "Capital One", "Regions Bank", "KeyBank", "Fifth Third Bank"];
const TERMS_BY_DEPT: Record<Department, NetTerms[]> = {
  fnb: ["Net 7", "Net 10", "Net 15", "Net 30"],
  rooms: ["Net 15", "Net 30", "Net 30", "Net 45"],
  ag: ["Net 30", "Net 30", "Net 15", "Due on receipt"],
  sm: ["Net 15", "Net 30", "Net 45"],
  utilities: ["Net 15", "Net 15", "Net 30"],
  its: ["Net 30", "Net 30", "Due on receipt"],
  pom: ["Net 15", "Net 30", "Net 30", "Net 45"],
  nonop: ["Net 30", "Net 60"],
  capex: ["Net 30", "Net 45", "Net 60"],
};
const FIRST = ["Alex", "Morgan", "Jamie", "Taylor", "Chris", "Pat", "Robin", "Casey", "Drew", "Jesse", "Kerry", "Lee", "Quinn", "Reese", "Sydney", "Avery"];
const LAST = ["Hart", "Delgado", "Brennan", "Okoye", "Sato", "Marsh", "Kowalski", "Reyes", "Fischer", "Lindgren", "Abbott", "Moreau", "Nakamura", "Price", "Valdez", "Whitaker"];

function initials(name: string): string {
  const words = name.replace(/[^A-Za-z0-9\s]/g, " ").split(/\s+/).filter((w) => w && !["and", "of", "the", "co", "inc"].includes(w.toLowerCase()));
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

function slugEmail(name: string): string {
  return name.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "").slice(0, 18);
}

function servedBy(seed: VendorSeed, rng: () => number): PropertyCode[] {
  if (seed.national) {
    const all = PROPERTIES.map((p) => p.code);
    if (seed.category === "fnb" || seed.category === "rooms" || seed.name === "Cintas" || seed.name === "Otis Elevator") return all;
    return all.filter(() => rng() < 0.6);
  }
  // Utilities are local to their city (Golden Gate Power and Gas serves San Francisco, not Los Angeles).
  if (seed.category === "utilities") {
    const city = PROPERTIES.filter((p) => p.city.startsWith(seed.city) || seed.city.startsWith(p.city)).map((p) => p.code);
    if (city.length > 0) return city;
  }
  const local = PROPERTIES.filter((p) => p.state === seed.state).map((p) => p.code);
  if (local.length > 0) return local;
  return [pick(rng, PROPERTIES).code];
}

function iso(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function buildVendor(seed: VendorSeed, i: number): Vendor {
  const rng = mulberry32(9100 + i * 53);
  const id = `V-${String(i + 1).padStart(3, "0")}`;
  const inactive = i >= INACTIVE_START && i < REQUIRED.length + MORE.length;
  const pending = seed.name === NEW_VENDOR_PENDING;

  const createdYear = rng() < 0.55 ? 2025 : 2024;
  const createdMonth = rangeInt(rng, 1, 12);
  const createdAt = `${iso(createdYear, createdMonth, rangeInt(rng, 1, 28))}T10:00:00-05:00`;
  const terms = seed.terms ?? pick(rng, TERMS_BY_DEPT[seed.category]);
  const bankName = pick(rng, BANKS);
  const accountLast4 = String(rangeInt(rng, 1000, 9999));
  const changedRecently = seed.name === "Lather and Co. Amenities";

  const required = i < REQUIRED.length;
  const w9Roll = rng();
  const coiRoll = rng();
  const w9: DocStatus = seed.name === "Greenline Grounds" ? "missing" : required ? "on-file" : w9Roll < 0.05 ? "missing" : w9Roll < 0.08 ? "expired" : "on-file";
  const coiStatus: DocStatus = required || seed.category === "fnb" || seed.category === "utilities" ? "on-file" : coiRoll < 0.07 ? "expired" : coiRoll < 0.11 ? "missing" : "on-file";
  const coiExpires = coiStatus === "missing" ? null : coiStatus === "expired" ? iso(2026, rangeInt(rng, 6, 9), rangeInt(rng, 1, 28)) : iso(2027, rangeInt(rng, 1, 12), rangeInt(rng, 1, 28));

  const hasContract = ["its", "pom", "utilities", "rooms"].includes(seed.category) && rng() < 0.55;
  const contractStart = iso(rangeInt(rng, 2024, 2025), rangeInt(rng, 1, 12), 1);
  const contract: Vendor["contract"] = hasContract
    ? { status: "on-file", start: contractStart, end: iso(Number(contractStart.slice(0, 4)) + rangeInt(rng, 2, 3), Number(contractStart.slice(5, 7)), 1), monthlyAmount: seed.category === "its" || seed.category === "pom" ? rangeInt(rng, 12, 90) * 50 : null }
    : { status: "none" };
  if (seed.name === "Metro Fiber") Object.assign(contract, { status: "on-file", start: "2025-04-01", end: "2028-03-31", monthlyAmount: 3_860 });
  if (seed.name === "Otis Elevator") Object.assign(contract, { status: "on-file", start: "2025-01-01", end: "2029-12-31", monthlyAmount: 2_450 });

  const contactName = `${pick(rng, FIRST)} ${pick(rng, LAST)}`;
  const domain = slugEmail(seed.name);

  const bankHistory: Vendor["bankHistory"] = [{ at: createdAt, bankName, accountLast4, changedBy: "Vendor onboarding" }];
  const bank = {
    bankName,
    routingLast4: String(rangeInt(rng, 1000, 9999)),
    accountLast4,
    verifiedAt: createdAt,
    lastChangedAt: createdAt,
  };

  return {
    id,
    name: seed.name,
    initials: initials(seed.name),
    category: seed.category,
    city: seed.city,
    state: seed.state,
    status: pending ? "pending-approval" : inactive ? "inactive" : "active",
    netTerms: terms,
    defaultMethod: seed.method ?? "ach",
    bank: changedRecently ? { ...bank } : bank,
    bankHistory,
    w9,
    certificateOfInsurance: { status: coiStatus, expiresAt: coiExpires },
    contract,
    propertiesServed: servedBy(seed, rng),
    contact: { name: contactName, email: `${contactName.split(" ")[0].toLowerCase()}@${domain}.com`, phone: `(${rangeInt(rng, 201, 989)}) 555-${String(rangeInt(rng, 100, 999)).padStart(4, "0")}` },
    address: `${rangeInt(rng, 10, 9800)} ${pick(rng, ["Commerce", "Industrial", "Harbor", "Market", "Main", "Park", "Union", "Lake"])} ${pick(rng, ["St", "Ave", "Blvd", "Way", "Dr"])}, ${seed.city}, ${seed.state}`,
    totalSpend: 0,
    spendLast30Days: 0,
    createdAt,
  };
}

export const BASE_VENDORS: Vendor[] = ALL.map(buildVendor);

/** Spend before the seeded bill history starts (Aug 1, 2026), by vendor. */
export function historicalSpend(vendor: Vendor): number {
  if (vendor.status === "pending-approval") return 0;
  const rng = mulberry32(4400 + Number(vendor.id.slice(2)));
  const months = (2026 - Number(vendor.createdAt.slice(0, 4))) * 12 + (7 - Number(vendor.createdAt.slice(5, 7)));
  const monthly: Record<Department, number> = { fnb: 38_000, rooms: 14_000, ag: 4_000, sm: 3_000, utilities: 16_000, its: 3_500, pom: 6_000, nonop: 9_000, capex: 12_000 };
  const scale = vendor.propertiesServed.length / 6;
  return Math.round(Math.max(1, months) * monthly[vendor.category] * scale * (0.3 + rng() * 0.6));
}

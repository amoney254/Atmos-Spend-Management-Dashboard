// Atmos Corporate Card cash back rules. 2% on supplies, F&B and maintenance supplies, 1% on
// everything else. "Supplies and F&B" is defined here, in one place, as an
// MCC list plus a merchant allowlist — edit these to change what earns 2%.

export const BASE_CASH_BACK_RATE = 0.01;
export const SUPPLIES_FNB_CASH_BACK_RATE = 0.02;

/** Merchant category codes that earn 2%. */
export const SUPPLIES_FNB_MCCS: Record<string, string> = {
  "5411": "Grocery stores and supermarkets",
  "5422": "Meat and seafood suppliers",
  "5441": "Candy and confectionery",
  "5451": "Dairy products",
  "5462": "Bakeries",
  "5499": "Specialty food markets",
  "5814": "Fast food and quick service",
  "5812": "Restaurants and caterers",
  "5169": "Chemicals and allied products (cleaning and janitorial)",
  "5087": "Janitorial and hotel supplies",
  "5137": "Linens and uniforms",
  "5139": "Hotel amenity suppliers",
  "5921": "Beer, wine and liquor for F&B outlets",
  "5200": "Home supply warehouses (maintenance and repair supplies)",
  "5251": "Hardware stores (maintenance and repair supplies)",
  "5085": "Industrial supplies (maintenance and repair)",
  "5261": "Lawn and garden supply (grounds)",
};

/** Merchants that earn 2% regardless of how their MCC is reported. */
export const SUPPLIES_FNB_MERCHANTS: string[] = [
  "Sysco",
  "US Foods",
  "Gordon Food Service",
  "Restaurant Depot",
  "Chef's Warehouse",
  "Ecolab",
  "Lather and Co. Amenities",
  "Coastal Linen Co.",
  "Uline",
  "Webstaurant Store",
  "Costco Business Center",
];

export type CashBackDecision = { rate: number; reason: string };

/** The cash back rate a card transaction earns, and why. */
export function cashBackFor(merchant: string, mcc: string): CashBackDecision {
  const listed = SUPPLIES_FNB_MERCHANTS.find((m) => m.toLowerCase() === merchant.toLowerCase());
  if (listed) return { rate: SUPPLIES_FNB_CASH_BACK_RATE, reason: `${listed} is on the supplies and F&B merchant list` };
  const mccName = SUPPLIES_FNB_MCCS[mcc];
  if (mccName) return { rate: SUPPLIES_FNB_CASH_BACK_RATE, reason: `MCC ${mcc} (${mccName}) is a supplies and F&B category` };
  return { rate: BASE_CASH_BACK_RATE, reason: `MCC ${mcc} is not a supplies and F&B category` };
}

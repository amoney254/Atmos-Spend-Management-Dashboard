import type { GlAccount, SageDimension } from "@/lib/types";

// USALI 11th edition chart of accounts as pulled from Hotelify's Sage
// Intacct. Expense accounts require location and department dimensions,
// capex requires location, balance sheet accounts require none. 6150 is a
// legacy account that is inactive in Sage, so it never appears in GL selects.
const raw: [string, string, GlAccount["type"], GlAccount["department"], boolean?][] = [
  ["1010", "Operating cash", "asset", null],
  ["1610", "FF&E", "asset", "capex"],
  ["1620", "Building improvements", "asset", "capex"],
  ["2010", "Accounts payable", "liability", null],
  ["2050", "FlexPay payable", "liability", null],
  ["2060", "Atmos Card payable", "liability", null],
  ["5220", "Guest supplies and amenities", "expense", "rooms"],
  ["5230", "Laundry and linen", "expense", "rooms"],
  ["5240", "Cleaning supplies", "expense", "rooms"],
  ["5250", "Rooms contract services", "expense", "rooms"],
  ["5110", "Food cost", "expense", "fnb"],
  ["5120", "Beverage cost", "expense", "fnb"],
  ["5130", "China, glass and silver", "expense", "fnb"],
  ["5140", "F&B contract services", "expense", "fnb"],
  ["6110", "Professional fees", "expense", "ag"],
  ["6120", "Uniforms", "expense", "ag"],
  ["6130", "Office supplies", "expense", "ag"],
  ["6140", "Bank fees", "expense", "ag"],
  ["6150", "Postage and delivery", "expense", "ag", false],
  ["6210", "Advertising", "expense", "sm"],
  ["6230", "Printing and collateral", "expense", "sm"],
  ["6310", "Electricity", "expense", "utilities"],
  ["6320", "Gas", "expense", "utilities"],
  ["6330", "Water and sewer", "expense", "utilities"],
  ["6340", "Waste removal", "expense", "utilities"],
  ["6410", "Guest internet", "expense", "its"],
  ["6420", "Software and licenses", "expense", "its"],
  ["6430", "Telecommunications", "expense", "its"],
  ["6510", "Building repairs", "expense", "pom"],
  ["6520", "Grounds and landscaping", "expense", "pom"],
  ["6530", "Elevator maintenance", "expense", "pom"],
  ["6540", "HVAC", "expense", "pom"],
  ["7110", "Insurance", "expense", "nonop"],
  ["7120", "Property taxes", "expense", "nonop"],
  ["7130", "Financing fees", "expense", "nonop"],
  ["7140", "Card rewards income", "income", "nonop"],
];

function dims(type: GlAccount["type"], department: GlAccount["department"]): SageDimension[] {
  if (department === "capex") return ["location"];
  if (type === "expense") return ["location", "department"];
  return [];
}

export const CHART_OF_ACCOUNTS: GlAccount[] = raw.map(([code, name, type, department, active = true]) => ({
  id: `GL-${code}`,
  code,
  name,
  type,
  department,
  active,
  requiredDimensions: dims(type, department),
}));

import type { Department } from "@/lib/types";

export const DEPARTMENT_LABEL: Record<Department, string> = {
  rooms: "Rooms",
  fnb: "Food and Beverage",
  ag: "Administrative and General",
  sm: "Sales and Marketing",
  utilities: "Utilities",
  its: "Information and Telecommunications Systems",
  pom: "Property Operations and Maintenance",
  nonop: "Non-operating",
  capex: "Capital expenditures",
};

/** Short labels for dense table cells. */
export const DEPARTMENT_SHORT: Record<Department, string> = {
  rooms: "Rooms",
  fnb: "F&B",
  ag: "A&G",
  sm: "S&M",
  utilities: "Utilities",
  its: "I&T",
  pom: "POM",
  nonop: "Non-operating",
  capex: "Capex",
};

export const DEPARTMENTS: Department[] = ["rooms", "fnb", "ag", "sm", "utilities", "its", "pom", "nonop", "capex"];

/** Operating departments (everything that counts toward cost per occupied room). */
export const OPERATING_DEPARTMENTS: Department[] = ["rooms", "fnb", "ag", "sm", "utilities", "its", "pom", "nonop"];

/** GL ranges per USALI department, as mapped to Sage Intacct. */
export const DEPARTMENT_GL_RANGES: Record<Department, string> = {
  rooms: "5200–5299",
  fnb: "5100–5199",
  ag: "6100–6199",
  sm: "6200–6299",
  utilities: "6300–6399",
  its: "6400–6499",
  pom: "6500–6599",
  nonop: "7100–7199",
  capex: "1610–1620",
};

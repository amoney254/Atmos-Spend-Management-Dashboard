import type { Department } from "@/lib/types";

// The hotel's own teams (Settings › Departments), separate from USALI.
// Each has a default USALI department, which the coding agent uses for its
// members' card charges. Seeded from cardholder and user titles.

export type Team = { id: string; name: string; defaultDept: Department; custom?: boolean };

export const DEFAULT_TEAMS: Team[] = [
  { id: "kitchen", name: "Kitchen", defaultDept: "fnb" },
  { id: "fnb", name: "Food & Beverage", defaultDept: "fnb" },
  { id: "housekeeping", name: "Housekeeping", defaultDept: "rooms" },
  { id: "front-office", name: "Front Office", defaultDept: "rooms" },
  { id: "engineering", name: "Engineering", defaultDept: "pom" },
  { id: "sales", name: "Sales & Marketing", defaultDept: "sm" },
  { id: "management", name: "Management", defaultDept: "ag" },
  { id: "finance", name: "Finance", defaultDept: "ag" },
];

const TITLE_TEAM: Record<string, string> = {
  "Executive Chef": "kitchen",
  "F&B Director": "fnb",
  "Executive Housekeeper": "housekeeping",
  "Chief Engineer": "engineering",
  "Director of Sales": "sales",
  "Front Office Manager": "front-office",
  "General Manager": "management",
  "AP Manager": "finance",
  "Regional Controller": "finance",
  "Chief Financial Officer": "finance",
  "AP Clerk": "finance",
};

/** The default team for a title ("Executive Chef" → Kitchen). Anyone unmatched sits in Finance. */
export function teamForTitle(title: string): string {
  return TITLE_TEAM[title] ?? "finance";
}

export function teamName(id: string, teams: Team[] = DEFAULT_TEAMS): string {
  return teams.find((t) => t.id === id)?.name ?? id;
}

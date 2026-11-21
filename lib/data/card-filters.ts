import type { CardTransaction, Department } from "@/lib/types";

// Card spend filters shared by Card › Transactions, Analytics and Rewards.
// They live in the URL: dept (comma list of USALI departments), category,
// team (the hotel's own department) and holder.

/** USALI departments offered as chips, in the order the brief lists them. */
export const USALI_CHIPS: Department[] = ["fnb", "rooms", "pom", "its", "sm", "ag", "utilities", "capex"];
export const USALI_CHIP_LABEL: Record<Department, string> = { fnb: "F&B", rooms: "Rooms", pom: "POM", its: "ITS", sm: "S&M", ag: "A&G", utilities: "Utilities", capex: "Capex", nonop: "Non-operating" };

export type CardSpendFilters = { depts: Department[]; category: string; team: string; holder: string };

export const NO_CARD_FILTERS: CardSpendFilters = { depts: [], category: "", team: "", holder: "" };

export function parseCardSpendFilters(get: (key: string) => string | null): CardSpendFilters {
  const depts = (get("dept") ?? "")
    .split(",")
    .filter((d): d is Department => (USALI_CHIPS as string[]).includes(d) || d === "nonop");
  return { depts: [...new Set(depts)], category: get("category") ?? "", team: get("team") ?? "", holder: get("holder") ?? "" };
}

/** URL value for a set of departments; null clears it. */
export function deptParam(depts: Department[]): string | null {
  return depts.length ? USALI_CHIPS.filter((d) => depts.includes(d)).join(",") : null;
}

export function toggleDept(depts: Department[], d: Department): Department[] {
  return depts.includes(d) ? depts.filter((x) => x !== d) : [...depts, d];
}

export function hasCardFilters(f: CardSpendFilters): boolean {
  return f.depts.length > 0 || !!f.category || !!f.team || !!f.holder;
}

/** Keep the transactions that match every active filter. Department chips are OR'd together. */
export function filterCardSpend<T extends Pick<CardTransaction, "department" | "category" | "cardholderId">>(txns: T[], f: CardSpendFilters, membership: Record<string, string>): T[] {
  if (!hasCardFilters(f)) return txns;
  return txns.filter((t) => {
    if (f.depts.length && !f.depts.includes(t.department)) return false;
    if (f.category && t.category !== f.category) return false;
    if (f.team && membership[t.cardholderId] !== f.team) return false;
    if (f.holder && t.cardholderId !== f.holder) return false;
    return true;
  });
}

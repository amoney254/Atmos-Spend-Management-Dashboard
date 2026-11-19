import { type ClassValue, clsx } from "clsx";

export function cn(...inputs: ClassValue[]) {
  return clsx(inputs);
}

/** Slugifies a seed-data label ("Revenue Management" → "revenue-management")
 * so category-to-color lookups stay robust against casing/spacing variance
 * in the source data instead of requiring an exact string match. */
export function normalize(value: string): string {
  return value.toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "");
}

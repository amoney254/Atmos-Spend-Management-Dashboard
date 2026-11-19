import { PROPERTIES, PROPERTY_CODES, REGIONS } from "@/lib/seed/properties";
import type { Property, PropertyCode } from "@/lib/types";

export { PROPERTIES, PROPERTY_CODES, REGIONS };

const BY_CODE = new Map(PROPERTIES.map((p) => [p.code, p]));

export function propertyByCode(code: string): Property | undefined {
  return BY_CODE.get(code as PropertyCode);
}

export function propertyName(code: string): string {
  return propertyByCode(code)?.name ?? code;
}

export function isPropertyCode(code: string | null | undefined): code is PropertyCode {
  return !!code && BY_CODE.has(code as PropertyCode);
}

export function propertiesByRegion(): { region: string; properties: Property[] }[] {
  return REGIONS.map((region) => ({ region, properties: PROPERTIES.filter((p) => p.region === region) })).filter((g) => g.properties.length > 0);
}

/** Properties in the current scope (null = all). */
export function propertiesInScope(scope: string | null): Property[] {
  if (!scope) return PROPERTIES;
  const p = propertyByCode(scope);
  return p ? [p] : PROPERTIES;
}

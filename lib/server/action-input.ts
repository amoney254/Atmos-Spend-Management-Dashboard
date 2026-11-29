// Validation for Server Function inputs. Server Functions are public POST
// endpoints, so every argument is untrusted until it passes these checks.

import type { AtmosCard, PropertyCode, Role, User } from "@/lib/types";
import { ROLE_TO_DB } from "@/lib/db/mappers";
import { PROPERTY_CODES } from "@/lib/seed/properties";
import type { ActionResult } from "@/lib/repositories/types";

export const invalid = <T = never>(message: string): ActionResult<T> => ({ ok: false, code: "invalid", message });

export const isId = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 64;
export const isText = (v: unknown, max: number): v is string => typeof v === "string" && v.length <= max;
export const isRole = (v: unknown): v is Role => typeof v === "string" && Object.prototype.hasOwnProperty.call(ROLE_TO_DB, v);
export const isMoney = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1e11;
export const isPropertyCode = (v: unknown): v is PropertyCode => typeof v === "string" && (PROPERTY_CODES as string[]).includes(v);

export function isScope(v: unknown): v is User["scope"] {
  return v === "all" || (Array.isArray(v) && v.length > 0 && v.length <= 50 && v.every(isPropertyCode));
}

export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const CARD_TYPES: AtmosCard["type"][] = ["physical", "virtual-recurring", "virtual-single-use"];
export const isCardType = (v: unknown): v is AtmosCard["type"] => CARD_TYPES.includes(v as AtmosCard["type"]);

// The only place credit limits and FlexPay rates are defined. Every fee,
// limit and availability number in the app is computed from these.
import type { Brand, FlexPayTerm } from "@/lib/types";

/** Atmos Corporate Card limit for the company. */
export const CARD_LIMIT = 500_000;

/** FlexPay limit: total repayments outstanding cannot exceed this. */
export const FLEXPAY_LIMIT = 1_000_000;

/** FlexPay fee as a share of the bill amount, by term in days. */
export const FLEXPAY_RATES: Record<FlexPayTerm, number> = { 30: 0.0157, 60: 0.0315 };

export const FLEXPAY_TERMS: FlexPayTerm[] = [30, 60];

/** Card sub-limits per property, by brand, inside CARD_LIMIT. Shared (allocated) virtual-card spend counts toward Group. */
export const CARD_SUB_LIMITS: Record<Brand | "Group", number> = { "Hotelify Grand": 60_000, "Hotelify Select": 40_000, "Hotelify Express": 25_000, Group: 100_000 };

/** FlexPay sub-limits per property, by brand, inside FLEXPAY_LIMIT. */
export const FLEXPAY_SUB_LIMITS: Record<Brand, number> = { "Hotelify Grand": 250_000, "Hotelify Select": 120_000, "Hotelify Express": 60_000 };

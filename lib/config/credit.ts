// The only place credit limits and FlexPay rates are defined. Every fee,
// limit and availability number in the app is computed from these.
// Sizing (design/NUMBERS.md): the card limit is ~1.0% of annual revenue,
// underwritten on revenue; property sub-limits follow each hotel's share of
// revenue and, with Group, sum to the card limit.
import type { Brand, FlexPayTerm, PropertyCode } from "@/lib/types";

/** ΛTMOS Corporate Card limit for the company. */
export const CARD_LIMIT = 3_000_000;

/** FlexPay limit: total repayments outstanding cannot exceed this. */
export const FLEXPAY_LIMIT = 2_500_000;

/** FlexPay fee as a share of the financed amount, by term in days. */
export const FLEXPAY_RATES: Record<FlexPayTerm, number> = { 30: 0.0157, 60: 0.0315 };

export const FLEXPAY_TERMS: FlexPayTerm[] = [30, 60];

/** Card sub-limits per property (by share of annual revenue) and Group, inside CARD_LIMIT. Shared (allocated) virtual-card spend counts toward Group. */
export const CARD_SUB_LIMITS: Record<PropertyCode | "GROUP", number> = {
  "NYC-MID": 440_000,
  "BOS-HBR": 240_000,
  "CHS-KNG": 130_000,
  "MIA-RBY": 490_000,
  "NSH-GUL": 110_000,
  "ORD-APT": 120_000,
  "AUS-CON": 190_000,
  "DEN-LDO": 100_000,
  "SFO-UNS": 410_000,
  "LAX-DTN": 200_000,
  "SAN-GAS": 110_000,
  "SEA-PKE": 170_000,
  GROUP: 290_000,
};

/** FlexPay sub-limits per property, by brand, inside FLEXPAY_LIMIT. */
export const FLEXPAY_SUB_LIMITS: Record<Brand, number> = { "Hotelify Grand": 400_000, "Hotelify Select": 200_000, "Hotelify Express": 100_000 };

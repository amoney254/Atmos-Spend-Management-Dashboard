// Banking relationship. Hotelify Group banks with one bank; each of its three
// accounts holds a virtual account per property (plus Group in Operating).
export const BANK_NAME = "First Harbor Bank";

/** Share of each property's prior-month total revenue moved to its Reserve virtual account on the 5th. */
export const RESERVE_FUNDING_RATE = 0.04;
export const RESERVE_FUNDING_DAY = 5;

/** Business days before each biweekly payroll run that payroll is funded. */
export const PAYROLL_FUNDING_LEAD_DAYS = 2;

/** ACH company entry description: "HTLFY {PROPERTY CODE} {INVOICE NUMBER}". */
export const ACH_DESCRIPTION_PREFIX = "HTLFY";

/**
 * Business days from the pay date until the vendor has the money, for rails
 * other than standard ACH (which follows achArrivalDate and the 3:00 PM ET
 * cutoff). Same-day ACH and domestic wires arrive on the pay date. Set these
 * to the bank's terms.
 */
export const RAIL_ARRIVAL_BUSINESS_DAYS = { "ach-same-day": 0, "wire-domestic": 0, "wire-international": 2, echeck: 2, "paper-check": 7 } as const;

// Requests to move a card charge from Everything else to Hotel operations.
// Atmos reviews each one against the receipt; most hotel supplies bought at
// general-merchandise stores qualify, gift cards never do.

export type TierRequestStatus = "review" | "approved" | "declined";

export type TierRequest = {
  id: string;
  txnId: string;
  /** What the purchase was, in the requester's words (a card category). */
  category: string;
  note: string;
  requestedBy: string;
  requestedAt: string;
  status: TierRequestStatus;
  decidedAt?: string;
  /** Extra cash back added when approved. */
  added?: number;
  /** Why it stays at Everything else. */
  reason?: string;
};

export const TIER_REQUESTS: TierRequest[] = [
  { id: "TQ-1", txnId: "T-5101", category: "Laundry and linen", note: "Bath towels for the fourth-floor refresh.", requestedBy: "Amanda Yeung", requestedAt: "2026-09-25T10:12:00-04:00", status: "approved", decidedAt: "2026-09-28T14:30:00-04:00", added: 6.38 },
  { id: "TQ-2", txnId: "T-5103", category: "Cleaning and janitorial", note: "Housekeeping cleaning supplies.", requestedBy: "Amanda Yeung", requestedAt: "2026-10-05T09:02:00-04:00", status: "approved", decidedAt: "2026-10-07T11:15:00-04:00", added: 4.13 },
  { id: "TQ-3", txnId: "T-5102", category: "Guest amenities", note: "Welcome kits for families staying the weekend.", requestedBy: "Amanda Yeung", requestedAt: "2026-10-16T15:40:00-04:00", status: "review" },
  { id: "TQ-4", txnId: "T-5006", category: "Guest amenities", note: "Gift card for a guest recovery.", requestedBy: "Sam Patel", requestedAt: "2026-10-12T08:20:00-04:00", status: "declined", decidedAt: "2026-10-13T10:05:00-04:00", reason: "Gift cards don't qualify." },
];

/** Cash back before the 90-day transaction window, for lifetime totals. */
export const CASH_BACK_2025 = 38_412.66;
export const CASH_BACK_2024 = 9_874.2;

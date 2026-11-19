// Sage Intacct sync timing. Atmos validates every bill against Sage before
// approval, so everything approved posts on the next 15-minute sync.

export const SYNC_INTERVAL_MIN = 15;
/** The last sync ran 4 minutes before SEED_NOW (Oct 19, 9:00 AM ET). */
export const LAST_SYNC_AT = "2026-10-19T08:56:00-04:00";
/** Syncs run at :11, :26, :41 and :56; 36 have run since midnight. */
export const SYNCS_TODAY = 36;

/** Journal lines created since the last sync wait for the next run (at most this many in the seed). */
export const MAX_PENDING = 5;

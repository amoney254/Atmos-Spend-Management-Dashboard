// Fixed anchor so seed data is deterministic across server and client
// renders (avoids hydration mismatches from Date.now()). Monday, Oct 19, 2026,
// 9:00 AM Eastern. Every "today", "this month" and "next 7 days" in the app
// is computed from this, never from the wall clock during render.
export const SEED_NOW = new Date("2026-10-19T09:00:00-04:00");

/** SEED_NOW as a calendar date (America/New_York). */
export const TODAY = "2026-10-19";

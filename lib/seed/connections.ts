import type { Connection, SyncRun } from "@/lib/types";
import { mulberry32, rangeInt } from "./rng";
import { PROPERTIES } from "./properties";
import { BANK_NAME } from "@/lib/config/banking";

// Data connections that put bills in operating context. Mews at DEN-LDO is
// degraded: its last successful sync was 3 hours before SEED_NOW.

const NOW_MS = new Date("2026-10-19T09:00:00-04:00").getTime();
const iso = (ms: number) => new Date(ms).toISOString().replace(".000Z", "Z");

function runs(seed: number, everyMin: number, base: number, lastMinAgo: number, opts: { failFirst?: number; failEvery?: number } = {}): SyncRun[] {
  const r = mulberry32(seed);
  return Array.from({ length: 20 }, (_, i) => {
    const t = NOW_MS - (lastMinAgo + i * everyMin) * 60_000;
    const failed = (opts.failFirst !== undefined && i < opts.failFirst) || (opts.failEvery ? i % opts.failEvery === opts.failEvery - 1 : false);
    return {
      id: `run-${seed}-${i}`,
      at: iso(t),
      records: failed ? 0 : rangeInt(r, Math.round(base * 0.7), Math.round(base * 1.3)),
      durationSec: rangeInt(r, 4, 48),
      result: failed ? (opts.failFirst !== undefined && i < opts.failFirst ? "partial" : "failed") : "success",
      note: failed ? (opts.failFirst !== undefined && i < opts.failFirst ? "DEN-LDO timed out · 4 of 5 properties synced" : "Timed out, retried next run") : undefined,
    } satisfies SyncRun;
  });
}

const TEAMS_EVENTS: [string, string][] = [
  ["Bill waiting for your approval", "Amanda Yeung"],
  ["Bill waiting for approval", "Hotel Finance > Northeast"],
  ["Payment failed or returned", "Finance > AP alerts"],
  ["Information needed to meet policy", "Dana Whitfield"],
  ["Connection degraded or disconnected", "Finance > Systems"],
  ["Bill waiting for approval", "Hotel Finance > Southeast"],
  ["Approval reminder", "Marcus Bell"],
];
const TEAMS_DELIVERIES = Array.from({ length: 20 }, (_, i) => {
  const [event, recipient] = TEAMS_EVENTS[i % TEAMS_EVENTS.length];
  return { id: `TD-${i + 1}`, at: iso(NOW_MS - (6 + i * 37) * 60_000), event, recipient, result: i === 11 ? ("failed" as const) : ("delivered" as const) };
});

const opera = PROPERTIES.filter((p) => p.pms === "Opera Cloud").map((p) => p.code);
const mews = PROPERTIES.filter((p) => p.pms === "Mews").map((p) => p.code);
const all = PROPERTIES.map((p) => p.code);

export const CONNECTIONS: Connection[] = [
  {
    id: "opera",
    name: "Opera Cloud",
    status: "connected",
    lastSyncAt: iso(NOW_MS - 4 * 60_000),
    lastSuccessfulSyncAt: iso(NOW_MS - 4 * 60_000),
    recordsToday: 18_442,
    coverage: `${opera.length} properties`,
    properties: opera,
    supplies: ["Occupancy", "Occupied room nights", "Groups and BEOs", "Rooms out of order", "Revenue on the books"],
    runs: runs(11, 15, 2_300, 4),
  },
  {
    id: "mews",
    name: "Mews",
    status: "degraded",
    lastSyncAt: iso(NOW_MS - 6 * 60_000),
    lastSuccessfulSyncAt: iso(NOW_MS - 180 * 60_000),
    recordsToday: 6_215,
    coverage: `${mews.length} properties`,
    properties: mews,
    supplies: ["Occupancy", "Occupied room nights", "Groups and BEOs", "Rooms out of order", "Revenue on the books"],
    statusNote: "DEN-LDO · Last successful sync 3 hours ago",
    runs: runs(12, 15, 1_200, 6, { failFirst: 12 }),
  },
  {
    id: "micros",
    name: "Micros",
    status: "connected",
    lastSyncAt: iso(NOW_MS - 9 * 60_000),
    lastSuccessfulSyncAt: iso(NOW_MS - 9 * 60_000),
    recordsToday: 9_870,
    coverage: `${all.length} properties`,
    properties: all,
    supplies: ["Covers by outlet", "F&B revenue by outlet", "Check averages"],
    runs: runs(13, 30, 820, 9),
  },
  {
    id: "adp",
    name: "ADP",
    status: "connected",
    lastSyncAt: iso(NOW_MS - 52 * 60_000),
    lastSuccessfulSyncAt: iso(NOW_MS - 52 * 60_000),
    recordsToday: 1_904,
    coverage: `${all.length} properties`,
    properties: all,
    supplies: ["Headcount by property", "Headcount by department"],
    runs: runs(14, 240, 640, 52),
  },
  {
    id: "sage",
    name: "Sage Intacct",
    status: "connected",
    lastSyncAt: iso(NOW_MS - 12 * 60_000),
    lastSuccessfulSyncAt: iso(NOW_MS - 12 * 60_000),
    recordsToday: 1_288,
    coverage: `${all.length} entities`,
    properties: all,
    supplies: ["GL accounts", "Prior-year actuals", "Budgets by USALI department", "Posted bills and payments"],
    runs: runs(15, 60, 210, 12, { failEvery: 9 }),
  },
  {
    id: "bank",
    name: "Bank feeds",
    displayName: BANK_NAME,
    status: "connected",
    lastSyncAt: iso(NOW_MS - 21 * 60_000),
    lastSuccessfulSyncAt: iso(NOW_MS - 21 * 60_000),
    recordsToday: 342,
    coverage: "3 accounts · 37 virtual accounts",
    properties: all,
    supplies: ["Virtual account balances", "Card settlements", "Settled payments", "ACH returns"],
    runs: runs(16, 60, 40, 21),
  },
  {
    id: "m365",
    name: "Microsoft 365 calendars",
    status: "connected",
    lastSyncAt: iso(NOW_MS - 9 * 60_000),
    lastSuccessfulSyncAt: iso(NOW_MS - 9 * 60_000),
    recordsToday: 142,
    coverage: "9 of 12 users",
    properties: all,
    supplies: ["Business trips (title, dates, destination)"],
    runs: runs(17, 30, 7, 9),
  },
  {
    id: "teams",
    name: "Microsoft Teams",
    status: "connected",
    lastSyncAt: iso(NOW_MS - 6 * 60_000),
    lastSuccessfulSyncAt: iso(NOW_MS - 6 * 60_000),
    recordsToday: 64,
    coverage: "Hotelify Group · hotelify.onmicrosoft.com",
    properties: all,
    supplies: ["Sends notifications and approval requests", "Receives replies with receipts and memos"],
    note: "Connected by Priya Raman · Sep 3, 2026",
    activityLabel: "Last activity",
    runs: [],
    deliveries: TEAMS_DELIVERIES,
  },
];

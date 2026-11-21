import type { Connection, SyncRun } from "@/lib/types";
import { mulberry32, rangeInt } from "./rng";
import { PROPERTIES } from "./properties";
import { BANK_NAME } from "@/lib/config/banking";

// What Atmos connects to: the accounting system (Sage Intacct), the bank,
// and messaging (email, SMS, Slack, Microsoft Teams) for receipt follow-ups
// and approvals. Atmos isn't connected to a PMS, POS, payroll or calendars.
// Every connection is healthy.

const NOW_MS = new Date("2026-10-19T09:00:00-04:00").getTime();
const iso = (ms: number) => new Date(ms).toISOString().replace(".000Z", "Z");

function runs(seed: number, everyMin: number, base: number, lastMinAgo: number): SyncRun[] {
  const r = mulberry32(seed);
  return Array.from({ length: 20 }, (_, i) => ({
    id: `run-${seed}-${i}`,
    at: iso(NOW_MS - (lastMinAgo + i * everyMin) * 60_000),
    records: rangeInt(r, Math.round(base * 0.7), Math.round(base * 1.3)),
    durationSec: rangeInt(r, 4, 48),
    result: "success",
  }));
}

function deliveries(prefix: string, events: [string, string][], everyMin: number, firstMinAgo: number) {
  return Array.from({ length: 16 }, (_, i) => {
    const [event, recipient] = events[i % events.length];
    return { id: `${prefix}-${i + 1}`, at: iso(NOW_MS - (firstMinAgo + i * everyMin) * 60_000), event, recipient, result: "delivered" as const };
  });
}

const all = PROPERTIES.map((p) => p.code);

export const CONNECTIONS: Connection[] = [
  {
    id: "sage",
    name: "Sage Intacct",
    status: "connected",
    lastSyncAt: iso(NOW_MS - 4 * 60_000),
    lastSuccessfulSyncAt: iso(NOW_MS - 4 * 60_000),
    recordsToday: 1_288,
    coverage: `${all.length} entities`,
    properties: all,
    supplies: ["GL accounts and dimensions", "Budgets by USALI department", "Statistical accounts for closed months: occupancy, occupied room nights, headcount", "Posted invoices, payments and card activity"],
    runs: runs(15, 15, 210, 4),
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
    supplies: ["Virtual account balances", "Card settlements", "Settled payments"],
    runs: runs(16, 60, 40, 21),
  },
  {
    id: "email",
    name: "Email",
    status: "connected",
    lastSyncAt: iso(NOW_MS - 3 * 60_000),
    lastSuccessfulSyncAt: iso(NOW_MS - 3 * 60_000),
    recordsToday: 118,
    coverage: "invoices@ and receipts@ inboxes · hotelify.com",
    properties: all,
    supplies: ["Receives invoices and receipts", "Sends receipt requests and approval reminders"],
    note: "Connected by Priya Raman · Aug 12, 2026",
    activityLabel: "Last activity",
    runs: [],
    deliveries: deliveries("EM", [["Receipt request", "Lucia Aziz"], ["Invoice received", "AP inbox"], ["Approval reminder", "Dana Whitfield"]], 41, 3),
  },
  {
    id: "sms",
    name: "SMS",
    status: "connected",
    lastSyncAt: iso(NOW_MS - 11 * 60_000),
    lastSuccessfulSyncAt: iso(NOW_MS - 11 * 60_000),
    recordsToday: 37,
    coverage: "ΛTMOS messaging number · 38 cardholders opted in",
    properties: all,
    supplies: ["Texts receipt requests", "Receives receipt photos by reply"],
    note: "Connected by Priya Raman · Aug 12, 2026",
    activityLabel: "Last activity",
    runs: [],
    deliveries: deliveries("SMS", [["Receipt request", "Isaac Lund"], ["Receipt received", "Hana Mori"], ["Receipt reminder", "Lena Hoffman"]], 53, 11),
  },
  {
    id: "slack",
    name: "Slack",
    status: "connected",
    lastSyncAt: iso(NOW_MS - 18 * 60_000),
    lastSuccessfulSyncAt: iso(NOW_MS - 18 * 60_000),
    recordsToday: 22,
    coverage: "hotelify.slack.com",
    properties: all,
    supplies: ["Sends receipt reminders and approval requests", "Receives replies with receipts"],
    note: "Connected by Priya Raman · Sep 3, 2026",
    activityLabel: "Last activity",
    runs: [],
    deliveries: deliveries("SL", [["Receipt reminder", "Gavin Laurent"], ["Invoice waiting for approval", "#finance-approvals"], ["Receipt received", "Omar Gold"]], 67, 18),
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
    deliveries: deliveries("TD", [["Invoice waiting for your approval", "Amanda Yeung"], ["Invoice waiting for approval", "Hotel Finance > Northeast"], ["Information needed to meet policy", "Dana Whitfield"], ["Approval reminder", "Marcus Bell"]], 37, 6),
  },
];

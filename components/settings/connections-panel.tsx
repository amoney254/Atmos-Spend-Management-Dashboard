"use client";

import { RefreshCw } from "lucide-react";
import { Card } from "@/components/primitives/card";
import { Button } from "@/components/primitives/button";
import { Drawer } from "@/components/primitives/drawer";
import { Pill, StatusDot, type PillTone } from "@/components/primitives/pill";
import { useQueryParams } from "@/hooks/use-query-state";
import { formatAgo, formatNumber, formatTimestamp } from "@/lib/format";
import { syncConnectionNow, useConnections } from "@/lib/stores/billpay-store";
import { toast } from "@/lib/stores/toast-store";
import type { Connection, ConnectionStatus, DataSource } from "@/lib/types";

const TONE: Record<ConnectionStatus, PillTone> = { connected: "positive", degraded: "warning", disconnected: "negative" };
const LABEL: Record<ConnectionStatus, string> = { connected: "Connected", degraded: "Degraded", disconnected: "Disconnected" };
const NAME: Record<string, string> = {};

const CONNECTION_ID: Record<DataSource, string> = {
  "Sage Intacct": "sage",
  "Bank feeds": "bank",
  Email: "email",
  SMS: "sms",
  Slack: "slack",
  "Microsoft Teams": "teams",
};

/** Settings › Connections, with that connection's sync history open. */
export function connectionHref(source?: DataSource | string): string {
  const id = source ? CONNECTION_ID[source as DataSource] ?? source : undefined;
  return id ? `/settings?tab=connections&connection=${id}` : "/settings?tab=connections";
}

export function connectionTitle(c: Connection): string {
  return c.displayName ?? NAME[c.name] ?? c.name;
}

export function ConnectionStatusPill({ status }: { status: ConnectionStatus }) {
  return (
    <Pill tone={TONE[status]}>
      <StatusDot tone={TONE[status]} />
      {LABEL[status]}
    </Pill>
  );
}

export function ConnectionsPanel() {
  const connections = useConnections();
  const { get, set } = useQueryParams();
  const openId = get("connection");
  const setOpenId = (id: string | null) => set({ connection: id });
  const open = connections.find((c) => c.id === openId) ?? null;
  return (
    <>
      <p className="text-[0.8125rem] text-text-secondary">ΛTMOS connects to your accounting system, your bank and the channels it uses to reach your team.</p>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(18.75rem,1fr))] gap-4">
        {connections.map((c) => (
          <button key={c.id} type="button" data-testid="connection-card" onClick={() => setOpenId(c.id)} className="rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30">
            <Card className="h-full p-5 transition-colors hover:border-border-strong">
              <div className="flex items-start justify-between gap-3">
                <h2 className="text-[0.9375rem] font-medium text-text-primary">{connectionTitle(c)}</h2>
                <ConnectionStatusPill status={c.status} />
              </div>
              {c.statusNote && <p className="mt-1 text-[max(11px,0.75rem)] text-warning">{c.statusNote}</p>}
              {c.note && <p className="mt-1 text-[max(11px,0.75rem)] text-text-secondary">{c.note}</p>}
              <dl className="mt-4 grid grid-cols-3 gap-3">
                <div>
                  <dt className="text-[max(11px,0.75rem)] text-text-tertiary">{c.activityLabel ?? "Last sync"}</dt>
                  <dd className="text-[0.8125rem] text-text-primary">{formatAgo(c.lastSyncAt)}</dd>
                </div>
                <div>
                  <dt className="text-[max(11px,0.75rem)] text-text-tertiary">Records today</dt>
                  <dd className="text-[0.8125rem] tabular-nums text-text-primary">{formatNumber(c.recordsToday)}</dd>
                </div>
                <div>
                  <dt className="text-[max(11px,0.75rem)] text-text-tertiary">Covers</dt>
                  <dd className="text-[0.8125rem] text-text-primary">{c.coverage}</dd>
                </div>
              </dl>
              <p className="mt-4 text-[max(11px,0.75rem)] text-text-tertiary">Supplies to BillPay</p>
              <ul className="mt-1 flex flex-wrap gap-1.5">
                {c.supplies.map((s) => (
                  <li key={s} className="rounded-full bg-surface-2 px-2 py-0.5 text-[max(11px,0.75rem)] text-text-secondary">
                    {s}
                  </li>
                ))}
              </ul>
            </Card>
          </button>
        ))}
      </div>
      <Drawer open={!!open} onClose={() => setOpenId(null)} title={open ? connectionTitle(open) : ""} subtitle={open ? `Last successful sync ${formatAgo(open.lastSuccessfulSyncAt)}` : undefined}>
        {open && (open.deliveries ? <DeliveryLog connection={open} /> : <SyncLog connection={open} />)}
      </Drawer>
    </>
  );
}

function SyncLog({ connection }: { connection: Connection }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <Button
          variant="primary"
          onClick={() => {
            syncConnectionNow(connection.id);
            toast(`${connectionTitle(connection)} synced.`);
          }}
        >
          <RefreshCw size="0.8125rem" />
          Sync now
        </Button>
      </div>
      <table className="w-full text-[max(11px,0.75rem)]">
        <thead>
          <tr className="border-b border-border text-left text-[max(11px,0.75rem)] font-normal text-text-tertiary">
            <th scope="col" className="py-2 font-medium">Time</th>
            <th scope="col" className="py-2 text-right font-medium">Records</th>
            <th scope="col" className="py-2 text-right font-medium">Duration</th>
            <th scope="col" className="py-2 pl-3 font-medium">Result</th>
          </tr>
        </thead>
        <tbody>
          {connection.runs.slice(0, 20).map((r) => (
            <tr key={r.id} className="border-b border-border">
              <td className="py-2 tabular-nums text-text-primary">{formatTimestamp(r.at)}</td>
              <td className="py-2 text-right tabular-nums text-text-secondary">{formatNumber(r.records)}</td>
              <td className="py-2 text-right tabular-nums text-text-secondary">{r.durationSec}s</td>
              <td className="py-2 pl-3">
                <Pill tone={r.result === "success" ? "positive" : r.result === "partial" ? "warning" : "negative"}>{r.result === "success" ? "Success" : r.result === "partial" ? "Partial" : "Failed"}</Pill>
                {r.note && <span className="mt-0.5 block text-[max(11px,0.6875rem)] text-text-tertiary">{r.note}</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Messaging connections: the last 20 deliveries. */
function DeliveryLog({ connection }: { connection: Connection }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <Button variant="primary" onClick={() => toast(`Test message sent to ${connectionTitle(connection)}.`)}>
          Send test
        </Button>
      </div>
      <table className="w-full text-[max(11px,0.75rem)]" aria-label="Deliveries">
        <thead>
          <tr className="border-b border-border text-left text-[max(11px,0.75rem)] font-normal text-text-tertiary">
            <th scope="col" className="py-2 font-medium">Time</th>
            <th scope="col" className="py-2 font-medium">Event</th>
            <th scope="col" className="py-2 font-medium">Recipient or channel</th>
            <th scope="col" className="py-2 pl-3 font-medium">Result</th>
          </tr>
        </thead>
        <tbody>
          {(connection.deliveries ?? []).slice(0, 20).map((d) => (
            <tr key={d.id} className="border-b border-border">
              <td className="whitespace-nowrap py-2 pr-2 tabular-nums text-text-primary">{formatTimestamp(d.at)}</td>
              <td className="py-2 pr-2 text-text-secondary">{d.event}</td>
              <td className="py-2 pr-2 text-text-secondary">{d.recipient}</td>
              <td className="py-2 pl-3">
                <Pill tone={d.result === "delivered" ? "positive" : "negative"}>{d.result === "delivered" ? "Delivered" : "Failed"}</Pill>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

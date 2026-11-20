"use client";

import { useMemo } from "react";
import Link from "next/link";
import { FileInput, Receipt, Tags, type LucideIcon } from "lucide-react";
import { Card, CardTitle } from "@/components/primitives/card";
import { Toggle } from "@/components/primitives/toggle";
import { Checkbox } from "@/components/primitives/checkbox";
import { Field, Input, Select } from "@/components/primitives/input";
import { Accordion } from "@/components/primitives/accordion";
import { NumberTile } from "@/components/primitives/number-tile";
import { PageBody, PageHeader } from "@/components/shared/page-header";
import { AgentStatusLine, CHANNEL_ICON } from "./agent-timeline";
import { CHANNEL_LABEL, formatAgentDay, formatHours, receiptAgentStats, type AgentChannel } from "@/lib/data/agents";
import { USALI_CHIP_LABEL } from "@/lib/data/card-filters";
import { formatDate, money, plural } from "@/lib/format";
import { TODAY } from "@/lib/seed/now";
import { agentActions, useAgents, useFollowUps, type AgentId } from "@/lib/stores/agents-store";
import { useCardTxns } from "@/lib/stores/card-store";
import { useBills, useVendors } from "@/lib/stores/billpay-store";
import { toast } from "@/lib/stores/toast-store";

const MONTH = TODAY.slice(0, 7);
const HOURS = Array.from({ length: 24 }, (_, h) => h);
const hourLabel = (h: number) => new Date(Date.UTC(2026, 0, 1, h)).toLocaleTimeString("en-US", { hour: "numeric", timeZone: "UTC" });

type Feed = { id: string; text: string; detail?: React.ReactNode; at: string; href?: string };

function AgentCard({ id, icon: Icon, name, description, stats, feed, feedSummary }: { id: AgentId; icon: LucideIcon; name: string; description: string; stats: { label: string; value: string }[]; feed: Feed[]; feedSummary: string }) {
  const { enabled } = useAgents();
  const on = enabled[id];
  return (
    <div className="flex flex-col gap-3" data-testid={`agent-${id}`}>
      <Card className="flex flex-col gap-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-2 text-text-primary">
              <Icon size="1.125rem" strokeWidth={1.75} />
            </span>
            <div>
              <CardTitle>{name}</CardTitle>
              <p className="mt-0.5 text-[0.8125rem] text-text-secondary">{description}</p>
            </div>
          </div>
          <Toggle
            checked={on}
            label={`${name} ${on ? "on" : "paused"}`}
            onChange={(v) => {
              agentActions.toggle(id, v);
              toast(`${name} ${v ? "turned on" : "paused"}.`);
            }}
          />
        </div>
        <dl className="grid grid-cols-2 gap-4">
          <div>
            <dt className="text-[0.75rem] text-text-tertiary">Status</dt>
            <dd className="mt-1 text-[0.9375rem] font-medium text-text-primary">{on ? "On" : "Paused"}</dd>
          </div>
          {stats.map((s) => (
            <div key={s.label}>
              <dt className="text-[0.75rem] text-text-tertiary">{s.label}</dt>
              <dd className="mt-1 text-[0.9375rem] font-medium tabular-nums text-text-primary">{s.value}</dd>
            </div>
          ))}
        </dl>
      </Card>
      <Accordion id={`feed-${id}`} title="Activity" summary={feedSummary}>
        <ul className="flex flex-col">
          {feed.map((f) => (
            <li key={f.id} className="flex items-start justify-between gap-4 border-b border-border py-2.5 text-[0.8125rem] last:border-b-0">
              <span className="min-w-0">
                {f.href ? (
                  <Link href={f.href} className="block truncate text-text-primary hover:underline">
                    {f.text}
                  </Link>
                ) : (
                  <span className="block truncate text-text-primary">{f.text}</span>
                )}
                {f.detail}
              </span>
              <span className="shrink-0 text-[0.75rem] tabular-nums text-text-tertiary">{f.at}</span>
            </li>
          ))}
        </ul>
      </Accordion>
    </div>
  );
}

function FollowUpSettings() {
  const { settings } = useAgents();
  const set = agentActions.settings;
  return (
    <Card className="flex flex-col gap-5" data-testid="followup-settings">
      <div>
        <CardTitle>Follow-up settings</CardTitle>
        <p className="mt-1 text-[0.8125rem] text-text-secondary">How the receipt agent reaches people. Messages are short, friendly and say exactly which charge they are about.</p>
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-[0.75rem] text-text-secondary">Channels</legend>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {(Object.keys(CHANNEL_LABEL) as AgentChannel[]).map((c) => {
            const Icon = CHANNEL_ICON[c];
            return (
              <span key={c} className="inline-flex items-center gap-1.5">
                <Checkbox label={CHANNEL_LABEL[c]} checked={settings.channels[c]} onChange={(on) => set({ channels: { ...settings.channels, [c]: on } })} />
                <Icon size="0.8125rem" className="text-text-tertiary" aria-hidden />
              </span>
            );
          })}
        </div>
      </fieldset>
      <div className="flex flex-wrap items-end gap-4">
        <Field label="First reminder after (hours)" htmlFor="fu-first">
          <Input id="fu-first" inputMode="numeric" className="w-28" value={String(settings.firstReminderHours)} onChange={(e) => set({ firstReminderHours: Number(e.target.value.replace(/\D/g, "")) || 1 })} />
        </Field>
        <Field label="Second reminder after (hours)" htmlFor="fu-second">
          <Input id="fu-second" inputMode="numeric" className="w-28" value={String(settings.secondReminderHours)} onChange={(e) => set({ secondReminderHours: Number(e.target.value.replace(/\D/g, "")) || 1 })} />
        </Field>
        <Field label="Let their manager know after (days)" htmlFor="fu-esc">
          <Input id="fu-esc" inputMode="numeric" className="w-28" value={String(settings.escalateAfterDays)} onChange={(e) => set({ escalateAfterDays: Number(e.target.value.replace(/\D/g, "")) || 1 })} />
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-4 border-t border-border pt-4">
        <Toggle checked={settings.escalate} label="Let the manager know when a receipt stays open" onChange={(v) => set({ escalate: v })} />
        <span className="text-[0.8125rem] text-text-primary">Let the manager know when a receipt stays open</span>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Toggle checked={settings.quietHours.enabled} label="Quiet hours" onChange={(v) => set({ quietHours: { ...settings.quietHours, enabled: v } })} />
        <span className="text-[0.8125rem] text-text-primary">Quiet hours, no messages from</span>
        <Select aria-label="Quiet hours start" className="h-8" value={settings.quietHours.start} disabled={!settings.quietHours.enabled} onChange={(e) => set({ quietHours: { ...settings.quietHours, start: Number(e.target.value) } })}>
          {HOURS.map((h) => (
            <option key={h} value={h}>
              {hourLabel(h)}
            </option>
          ))}
        </Select>
        <span className="text-[0.8125rem] text-text-primary">to</span>
        <Select aria-label="Quiet hours end" className="h-8" value={settings.quietHours.end} disabled={!settings.quietHours.enabled} onChange={(e) => set({ quietHours: { ...settings.quietHours, end: Number(e.target.value) } })}>
          {HOURS.map((h) => (
            <option key={h} value={h}>
              {hourLabel(h)}
            </option>
          ))}
        </Select>
        <span className="text-[0.8125rem] text-text-tertiary">in each person&apos;s property time</span>
      </div>
    </Card>
  );
}

/** /agents: what Atmos does on its own, with counts, activity and settings. */
export function AgentsView() {
  const followUps = useFollowUps();
  const txns = useCardTxns();
  const bills = useBills();
  const vendors = useVendors();
  const stats = receiptAgentStats(followUps, MONTH);

  const receiptFeed: Feed[] = useMemo(
    () =>
      [...followUps]
        .sort((a, b) => (b.events.at(-1)?.at ?? "").localeCompare(a.events.at(-1)?.at ?? ""))
        .slice(0, 8)
        .map((f) => ({ id: f.subject.id, text: `${f.subject.personName} · ${f.subject.merchant} · ${money(f.subject.amount)}`, detail: <AgentStatusLine followUp={f} />, at: f.events.at(-1) ? formatAgentDay(f.events.at(-1)!.at) : "", href: f.subject.kind === "txn" ? `/card/transactions?txn=${f.subject.id}` : `/expenses/${f.subject.id}` })),
    [followUps]
  );

  const monthTxns = txns.filter((t) => t.date.startsWith(MONTH) && t.status !== "declined");
  const coded = monthTxns.filter((t) => t.glAccount);
  const codingFeed: Feed[] = [...coded]
    .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time))
    .slice(0, 8)
    .map((t) => ({ id: t.id, text: `${t.merchant} · ${money(t.amount)} → ${USALI_CHIP_LABEL[t.department]} · ${t.glAccount}`, at: formatDate(t.date), href: `/card/transactions?txn=${t.id}` }));

  const captured = bills.filter((b) => b.receivedVia === "email" && b.receivedAt.slice(0, 7) === MONTH);
  const vendorName = (id: string | null) => vendors.find((v) => v.id === id)?.name ?? "New vendor";
  const captureFeed: Feed[] = [...captured]
    .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt))
    .slice(0, 8)
    .map((b) => ({ id: b.id, text: `${vendorName(b.vendorId)} ${b.invoiceNumber} · ${money(b.total)}`, detail: <span className="text-[0.75rem] text-text-tertiary">{b.status === "draft" ? "Draft ready for review" : "Draft created, now in BillPay"}</span>, at: formatDate(b.receivedAt.slice(0, 10)), href: `/billpay/bills/${b.id}` }));

  return (
    <PageBody>
      <PageHeader title="Agents" subtitle="What ΛTMOS handles on its own, and how it is going this month." />
      <NumberTile photo="sorbet" label="Receipts collected by ΛTMOS this month" value={String(stats.collected)} caption={`Median time to receipt ${formatHours(stats.medianHours).toLowerCase()} · ${stats.afterOneReminder} of ${stats.collected} after one reminder or less`} />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <AgentCard
          id="receipts"
          icon={Receipt}
          name="Receipt follow-ups"
          description="Asks for the receipt when a charge posts, reminds, and lets the manager know if it stays open."
          stats={[
            { label: "Collected this month", value: String(stats.collected) },
            { label: "Being collected", value: String(stats.waiting) },
            { label: "Median time to receipt", value: formatHours(stats.medianHours) },
          ]}
          feed={receiptFeed}
          feedSummary={`${plural(stats.waiting, "receipt")} being collected`}
        />
        <AgentCard
          id="coding"
          icon={Tags}
          name="USALI coding"
          description="Codes each card charge to a USALI department and GL account from the merchant and the cardholder's team."
          stats={[
            { label: "Coded this month", value: String(coded.length) },
            { label: "Share coded", value: monthTxns.length ? `${Math.round((coded.length / monthTxns.length) * 100)}%` : "—" },
          ]}
          feed={codingFeed}
          feedSummary={`${coded.length} charges coded in ${formatDate(`${MONTH}-01`).split(" ")[0]}`}
        />
        <AgentCard
          id="capture"
          icon={FileInput}
          name="Invoice capture"
          description="Reads invoices sent to the AP inbox and turns them into BillPay drafts with vendor, amounts and coding filled in."
          stats={[
            { label: "Drafts this month", value: String(captured.length) },
            { label: "Waiting for review", value: String(captured.filter((b) => b.status === "draft").length) },
          ]}
          feed={captureFeed}
          feedSummary={`${plural(captured.length, "invoice")} captured from email`}
        />
      </div>
      <FollowUpSettings />
    </PageBody>
  );
}

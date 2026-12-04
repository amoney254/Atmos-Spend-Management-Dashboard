"use client";

import { useMemo } from "react";
import Link from "next/link";
import { Receipt, RotateCcw } from "lucide-react";
import { Card, CardTitle } from "@/components/primitives/card";
import { Toggle } from "@/components/primitives/toggle";
import { Checkbox } from "@/components/primitives/checkbox";
import { Field, Input, Select } from "@/components/primitives/input";
import { Accordion } from "@/components/primitives/accordion";
import { NumberTile } from "@/components/primitives/number-tile";
import { SegmentedControl } from "@/components/primitives/segmented";
import { PageBody, PageHeader } from "@/components/shared/page-header";
import { CHANNEL_ICON } from "./agent-timeline";
import { CHANNEL_LABEL, formatAgentDay, formatAgentTime, formatHours, receiptAgentStats, type AgentChannel, type AgentMode, type AgentTone } from "@/lib/data/agents";
import { RECEIPT_POLICY_SENTENCE, RECEIPT_THRESHOLD } from "@/lib/data/agent-plan";
import { composeMessage } from "@/lib/logic/receipt-agent";
import { LENIENCY_LABEL, boundsFor, hasOwnBounds, type HotelBounds, type Leniency } from "@/lib/logic/receipt-bounds";
import { money, plural } from "@/lib/format";
import { TODAY } from "@/lib/seed/now";
import { agentActions, useAgents, useFollowUps } from "@/lib/stores/agents-store";
import { toast } from "@/lib/stores/toast-store";
import { PROPERTIES } from "@/lib/data/properties";
import { USERS } from "@/lib/seed/users";
import { Button } from "@/components/primitives/button";
import { DataTable, EntityCell, type Column } from "@/components/primitives/table";
import type { PropertyOwner } from "@/lib/types";

/** One line in the decision feed: what the agent did and why. */
type Decision = { id: string; at: string; title: string; why: string; needsPerson: boolean; href: string };

const MONTH = TODAY.slice(0, 7);
const HOURS = Array.from({ length: 24 }, (_, h) => h);
const hourLabel = (h: number) => new Date(Date.UTC(2026, 0, 1, h)).toLocaleTimeString("en-US", { hour: "numeric", timeZone: "UTC" });
const pct = (x: number | null) => (x === null ? "—" : `${Math.round(x * 100)}%`);

/** A decision feed: what the agent did and why, newest first. */
function DecisionFeed({ id, items, summary }: { id: string; items: Decision[]; summary: string }) {
  return (
    <Accordion id={`feed-${id}`} title="Decisions" summary={summary}>
      <ul className="flex flex-col" aria-label="Decisions">
        {items.slice(0, 12).map((d) => (
          <li key={`${d.id}-${d.at}-${d.title}`} className="flex items-start justify-between gap-4 border-b border-border py-2.5 text-[0.8125rem] last:border-b-0">
            <span className="min-w-0">
              <Link href={d.href} className="block truncate text-text-primary hover:underline">
                {d.title}
              </Link>
              <span className={d.needsPerson ? "block text-[max(11px,0.75rem)] text-accent-ink" : "block text-[max(11px,0.75rem)] text-text-tertiary"} data-why="">
                {d.why}
              </span>
            </span>
            <span className="shrink-0 text-[max(11px,0.75rem)] tabular-nums text-text-tertiary">{formatAgentDay(d.at)}</span>
          </li>
        ))}
      </ul>
    </Accordion>
  );
}

function ModeSwitch({ label, value, fixedLabel, onChange }: { label: string; value: AgentMode; fixedLabel: string; onChange: (m: AgentMode) => void }) {
  return <SegmentedControl size="sm" role="tablist" ariaLabel={label} className="self-start" active={value} onChange={(k) => onChange(k as AgentMode)} segments={[{ key: "autonomous", label: "Autonomous" }, { key: "fixed", label: fixedLabel }]} />;
}

const SAMPLE = { kind: "txn" as const, id: "sample", personId: "sample", personName: "Maria Lopez", merchant: "Home Depot Pro", amount: 412.18, postedAt: `${TODAY}T10:12:00-04:00`, propertyCode: "NYC-MID", asks: ["receipt" as const] };

/** Receipt follow-ups: Autonomous (guardrails) or Fixed schedule (the cadence). */
function FollowUpSettings() {
  const { settings } = useAgents();
  const set = agentActions.settings;
  return (
    <section className="flex flex-col gap-5" data-testid="followup-settings" aria-label="Settings">
      <h3 className="text-[0.9375rem] font-semibold text-text-primary">Settings</h3>
      <div className="flex flex-col gap-1.5">
        <span className="text-[max(11px,0.75rem)] text-text-secondary">Follow-up style</span>
        <ModeSwitch label="Follow-up style" value={settings.mode} fixedLabel="Fixed schedule" onChange={(mode) => set({ mode })} />
        <span className="text-[max(11px,0.75rem)] text-text-tertiary">{settings.mode === "autonomous" ? "Picks the time, channel and pace for each person within these guardrails." : "Sends on the same cadence for everyone."}</span>
      </div>
      <p className="rounded-[0.75rem] bg-surface-2 px-4 py-3 text-[0.8125rem] text-text-secondary" data-testid="receipt-threshold">
        Receipts over {money(RECEIPT_THRESHOLD)} · from the card policy: “{RECEIPT_POLICY_SENTENCE}”
      </p>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-[max(11px,0.75rem)] text-text-secondary">Allowed channels</legend>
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
      </div>

      {settings.mode === "autonomous" ? (
        <div className="flex flex-col gap-5 border-t border-border pt-5" data-testid="guardrails">
          <Field label="Most messages per person per week" htmlFor="fu-max">
            <Input id="fu-max" inputMode="numeric" className="w-28" value={String(settings.maxPerWeek)} onChange={(e) => set({ maxPerWeek: Math.max(1, Number(e.target.value.replace(/\D/g, "")) || 1) })} />
          </Field>
          <div className="flex flex-col gap-2">
            <span className="text-[max(11px,0.75rem)] text-text-secondary">Tone</span>
            <SegmentedControl size="sm" role="tablist" ariaLabel="Tone" className="self-start" active={settings.tone} onChange={(k) => set({ tone: k as AgentTone })} segments={[{ key: "warm", label: "Warm" }, { key: "neutral", label: "Neutral" }, { key: "firm", label: "Firm" }]} />
            <p className="max-w-[46ch] rounded-[var(--radius-tile)] rounded-tl-[0.375rem] bg-surface-2 px-3.5 py-2.5 text-[0.8125rem] leading-relaxed text-text-primary" data-testid="tone-sample">
              {composeMessage(SAMPLE.personName, [SAMPLE], settings.tone)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Toggle checked={settings.escalate} label="May escalate" onChange={(v) => set({ escalate: v })} />
            <span className="text-[0.8125rem] text-text-primary">May let the hotel&apos;s escalation contact know when a receipt stays open near statement close</span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Toggle checked={settings.tellBeforeEscalating} label="Tell the cardholder before escalating" disabled={!settings.escalate} onChange={(v) => set({ tellBeforeEscalating: v })} />
            <span className="text-[0.8125rem] text-text-primary">Tell the cardholder before escalating</span>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-4 border-t border-border pt-5" data-testid="fixed-cadence">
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
          <p className="text-[max(11px,0.75rem)] text-text-tertiary">The first request goes out when the charge posts.</p>
        </div>
      )}
    </section>
  );
}

const LENIENCY_HELP: Record<Leniency, string> = {
  relaxed: "Waits past each person's usual reply window; at most 2 messages a week; escalates only in the last 2 days before statement close.",
  balanced: "Asks in each person's next reply window; the weekly limit above; escalates in the last 2.5 days before close.",
  strict: "Asks the same day; daily reminders within quiet hours; escalates in the last 5 days before close.",
};

function NumberField({ id, label, value, onChange, prefix }: { id: string; label: string; value: number; onChange: (n: number) => void; prefix?: string }) {
  return (
    <Field label={label} htmlFor={id}>
      <span className="flex items-center gap-1.5">
        {prefix && <span className="text-[0.8125rem] text-text-tertiary">{prefix}</span>}
        <Input id={id} inputMode="numeric" className="w-24" value={String(value)} onChange={(e) => onChange(Math.max(0, Number(e.target.value.replace(/[^\d]/g, "")) || 0))} />
      </span>
    </Field>
  );
}

const gmName = (code: PropertyOwner) => {
  const p = PROPERTIES.find((x) => x.code === code);
  return USERS.find((u) => u.id === p?.gmUserId)?.name ?? "Amanda Yeung";
};

/** Each hotel's leniency and urgency: a group default, then a row per property. */
function HotelBoundsSection({ openByProperty }: { openByProperty: Map<string, number> }) {
  const { bounds, settings } = useAgents();
  const g = bounds.group;
  type Row = { code: PropertyOwner; name: string; b: HotelBounds; own: boolean };
  const rows: Row[] = PROPERTIES.map((p) => ({ code: p.code, name: p.name, b: boundsFor(bounds, p.code), own: hasOwnBounds(bounds, p.code) }));
  const setRow = (code: PropertyOwner, patch: Partial<HotelBounds>) => agentActions.propertyBounds(code, patch);
  const columns: Column<Row>[] = [
    { key: "property", header: "Property", render: (r) => <EntityCell name={r.name.replace("Hotelify ", "")} sub={r.own ? "Own settings" : "Group default"} avatarName={r.name} />, sortValue: (r) => r.name },
    {
      key: "leniency",
      header: "Leniency",
      render: (r) => (
        <Select aria-label={`Leniency at ${r.name}`} className="h-8 w-[7.5rem]" value={r.b.leniency} onChange={(e) => setRow(r.code, { leniency: e.target.value as Leniency })}>
          {(Object.keys(LENIENCY_LABEL) as Leniency[]).map((l) => (
            <option key={l} value={l}>
              {LENIENCY_LABEL[l]}
            </option>
          ))}
        </Select>
      ),
      sortValue: (r) => r.b.leniency,
    },
    { key: "speed", header: "Speed up", render: (r) => <span className="flex items-center gap-1.5"><Input aria-label={`Speed-up days at ${r.name}`} inputMode="numeric" className="h-8 w-16" value={String(r.b.speedUpDays)} onChange={(e) => setRow(r.code, { speedUpDays: Math.max(0, Number(e.target.value.replace(/\D/g, "")) || 0) })} /><span className="text-[max(11px,0.75rem)] text-text-tertiary">days</span></span>, sortValue: (r) => r.b.speedUpDays },
    { key: "amount", header: "Chase above", render: (r) => <span className="flex items-center gap-1.5"><span className="text-[max(11px,0.75rem)] text-text-tertiary">$</span><Input aria-label={`Chase sooner above at ${r.name}`} inputMode="numeric" className="h-8 w-24" value={String(r.b.chaseAbove)} onChange={(e) => setRow(r.code, { chaseAbove: Math.max(0, Number(e.target.value.replace(/\D/g, "")) || 0) })} /></span>, sortValue: (r) => r.b.chaseAbove },
    {
      key: "contact",
      header: "Escalation contact",
      render: (r) => (
        <Select aria-label={`Escalation contact at ${r.name}`} className="h-8 w-[13rem]" value={r.b.escalateTo} disabled={!settings.escalate} onChange={(e) => setRow(r.code, { escalateTo: e.target.value as "gm" | "finance" })}>
          <option value="gm">{gmName(r.code)} (GM)</option>
          <option value="finance">Amanda Yeung (Finance)</option>
        </Select>
      ),
    },
    { key: "open", header: "Open", align: "right", render: (r) => <span className="tabular-nums">{openByProperty.get(r.code) ?? 0}</span>, sortValue: (r) => openByProperty.get(r.code) ?? 0 },
    {
      key: "reset",
      header: "",
      render: (r) =>
        r.own ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              agentActions.resetProperty(r.code);
              toast(`${r.name} reset to the group default.`);
            }}
          >
            <RotateCcw size="0.8125rem" />
            Reset to group default
          </Button>
        ) : null,
    },
  ];
  return (
    <section className="flex flex-col gap-5" aria-label="Each hotel's bounds" data-testid="hotel-bounds">
      <div>
        <h3 className="text-[0.9375rem] font-semibold text-text-primary">Each hotel&apos;s bounds</h3>
        <p className="mt-1 text-[0.8125rem] text-text-secondary">{settings.mode === "autonomous" ? "Autonomous follow-ups decide inside these bounds. The why lines cite them." : "The fixed schedule uses its cadence and ignores leniency; the urgency settings still apply when it switches to autonomous."}</p>
      </div>
      <div className="flex flex-col gap-4 rounded-[var(--radius-tile)] bg-surface-2 p-4" data-testid="group-default">
        <span className="text-[max(11px,0.75rem)] font-medium text-text-secondary">Group default</span>
        <div className="flex flex-col gap-1.5">
          <span className="text-[max(11px,0.75rem)] text-text-secondary">Leniency</span>
          <SegmentedControl size="sm" role="tablist" ariaLabel="Group leniency" className="self-start" active={g.leniency} onChange={(k) => agentActions.groupBounds({ leniency: k as Leniency })} segments={(Object.keys(LENIENCY_LABEL) as Leniency[]).map((l) => ({ key: l, label: LENIENCY_LABEL[l] }))} />
          <span className="max-w-[60ch] text-[max(11px,0.75rem)] text-text-tertiary" data-testid="leniency-help">{LENIENCY_HELP[g.leniency]}</span>
        </div>
        <div className="flex flex-wrap items-end gap-5">
          <NumberField id="speed-up" label="Speed up days before statement close" value={g.speedUpDays} onChange={(n) => agentActions.groupBounds({ speedUpDays: n })} />
          <NumberField id="chase-above" label="Chase sooner above" prefix="$" value={g.chaseAbove} onChange={(n) => agentActions.groupBounds({ chaseAbove: n })} />
          <div className="flex flex-col gap-1.5">
            <span className="text-[max(11px,0.75rem)] text-text-secondary">Receipt threshold</span>
            <span className="h-9 text-[0.8125rem] leading-9 text-text-primary" data-testid="receipt-threshold">
              Over {money(RECEIPT_THRESHOLD)} · from the card policy
            </span>
          </div>
        </div>
        <p className="text-[max(11px,0.75rem)] text-text-tertiary">Card policy: “{RECEIPT_POLICY_SENTENCE}”</p>
      </div>
      <DataTable ariaLabel="Each hotel's bounds" columns={columns} data={rows} rowKey={(r) => r.code} density="compact" />
    </section>
  );
}

/**
 * /agents: the receipt agent. The sorbet hero, then Receipt follow-ups as the
 * page's main content: its month in numbers, settings, each hotel's bounds,
 * and its decisions with reasons. Coding and captured drafts are plain facts
 * on transactions and invoices, not agents.
 */
export function AgentsView() {
  const followUps = useFollowUps();
  const { settings, enabled } = useAgents();
  const stats = receiptAgentStats(followUps, MONTH);
  const on = enabled.receipts;

  const receiptFeed: Decision[] = useMemo(
    () =>
      followUps
        .flatMap((f) => f.events.filter((e) => e.why).map((e) => ({ id: f.subject.id, at: e.at, title: `${e.label} · ${f.subject.merchant}, ${money(f.subject.amount)}`, why: e.why!, needsPerson: e.kind === "escalated", href: f.subject.kind === "txn" ? `/card/transactions?tab=all&range=90d&txn=${f.subject.id}` : `/expenses/${f.subject.id}` })))
        .sort((a, b) => b.at.localeCompare(a.at)),
    [followUps]
  );
  const openByProperty = useMemo(() => {
    const m = new Map<string, number>();
    for (const f of followUps) if (f.status === "waiting") m.set(f.subject.propertyCode, (m.get(f.subject.propertyCode) ?? 0) + 1);
    return m;
  }, [followUps]);
  const metrics = [
    { label: "Receipts collected", value: String(stats.collected) },
    { label: "Being collected", value: String(stats.waiting) },
    { label: "Median time to receipt", value: formatHours(stats.medianHours) },
    { label: "Messages per receipt", value: stats.messagesPerReceipt === null ? "—" : stats.messagesPerReceipt.toFixed(1) },
    { label: "No one else involved", value: pct(stats.noHumanShare) },
    { label: "Matched from forwarded email", value: String(stats.forwarded) },
  ];

  return (
    <PageBody>
      <PageHeader title="Agents" subtitle="ΛTMOS collects missing receipts on its own, inside each hotel's bounds." />
      <NumberTile photo="sorbet" label="Receipts collected by ΛTMOS this month" value={String(stats.collected)} caption={`Median time to receipt ${formatHours(stats.medianHours).toLowerCase()} · ${pct(stats.noHumanShare)} with no one else involved`} />
      <Card className="flex flex-col gap-6" data-testid="agent-receipts">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-2 text-text-primary">
              <Receipt size="1.125rem" strokeWidth={1.75} />
            </span>
            <div>
              <CardTitle>Receipt follow-ups</CardTitle>
              <p className="mt-0.5 max-w-[70ch] text-[0.8125rem] text-text-secondary">Asks for what&apos;s missing at the moment each person usually replies, on the channel they answer fastest, and stops the moment it arrives.</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-[0.8125rem] text-text-secondary">{on ? (settings.mode === "autonomous" ? "On · autonomous" : "On · fixed schedule") : "Paused"}</span>
            <Toggle
              checked={on}
              label={`Receipt follow-ups ${on ? "on" : "paused"}`}
              onChange={(v) => {
                agentActions.toggle("receipts", v);
                toast(`Receipt follow-ups ${v ? "turned on" : "paused"}.`);
              }}
            />
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-6" data-testid="agent-metrics">
          {metrics.map((m) => (
            <div key={m.label}>
              <dt className="text-[max(11px,0.75rem)] text-text-tertiary">{m.label}</dt>
              <dd className="mt-1 text-[0.9375rem] font-medium tabular-nums text-text-primary">{m.value}</dd>
            </div>
          ))}
        </dl>
        <div className="border-t border-border pt-6">
          <FollowUpSettings />
        </div>
        <div className="border-t border-border pt-6">
          <HotelBoundsSection openByProperty={openByProperty} />
        </div>
        <DecisionFeed id="receipts" items={receiptFeed} summary={`${plural(stats.waiting, "receipt")} being collected · last: ${receiptFeed[0] ? `${receiptFeed[0].why}, ${formatAgentDay(receiptFeed[0].at)} ${formatAgentTime(receiptFeed[0].at)}` : "—"}`} />
      </Card>
    </PageBody>
  );
}

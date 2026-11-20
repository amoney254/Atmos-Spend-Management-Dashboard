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
import { SegmentedControl } from "@/components/primitives/segmented";
import { PageBody, PageHeader } from "@/components/shared/page-header";
import { CHANNEL_ICON } from "./agent-timeline";
import { CHANNEL_LABEL, formatAgentDay, formatAgentTime, formatHours, receiptAgentStats, type AgentChannel, type AgentMode, type AgentTone } from "@/lib/data/agents";
import { RECEIPT_POLICY_SENTENCE, RECEIPT_THRESHOLD } from "@/lib/data/agent-plan";
import { composeMessage } from "@/lib/logic/receipt-agent";
import { CAPITALIZATION_THRESHOLD, captureDecisions, codingDecisions, type Decision } from "@/lib/logic/other-agents";
import { money, plural } from "@/lib/format";
import { TODAY } from "@/lib/seed/now";
import { agentActions, useAgents, useFollowUps, type AgentId } from "@/lib/stores/agents-store";
import { useCardTxns } from "@/lib/stores/card-store";
import { useBills, useVendors } from "@/lib/stores/billpay-store";
import { useTeams } from "@/lib/stores/teams-store";
import { toast } from "@/lib/stores/toast-store";
import { RECURRING_BILLS } from "@/lib/seed/recurring";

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

function AgentCard({ id, icon: Icon, name, description, mode, onMode, fixedLabel, stats, feed, feedSummary, children }: { id: AgentId; icon: LucideIcon; name: string; description: string; mode: AgentMode; onMode: (m: AgentMode) => void; fixedLabel: string; stats: { label: string; value: string }[]; feed: Decision[]; feedSummary: string; children?: React.ReactNode }) {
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
        <div className="flex flex-col gap-1.5">
          <span className="text-[max(11px,0.75rem)] text-text-tertiary">Mode</span>
          <ModeSwitch label={`${name} mode`} value={mode} fixedLabel={fixedLabel} onChange={onMode} />
        </div>
        <dl className="grid grid-cols-2 gap-4">
          <div>
            <dt className="text-[max(11px,0.75rem)] text-text-tertiary">Status</dt>
            <dd className="mt-1 text-[0.9375rem] font-medium text-text-primary">{on ? (mode === "autonomous" ? "On · autonomous" : `On · ${fixedLabel.toLowerCase()}`) : "Paused"}</dd>
          </div>
          {stats.map((s) => (
            <div key={s.label}>
              <dt className="text-[max(11px,0.75rem)] text-text-tertiary">{s.label}</dt>
              <dd className="mt-1 text-[0.9375rem] font-medium tabular-nums text-text-primary">{s.value}</dd>
            </div>
          ))}
        </dl>
        {children}
      </Card>
      <DecisionFeed id={id} items={feed} summary={feedSummary} />
    </div>
  );
}

const SAMPLE = { kind: "txn" as const, id: "sample", personId: "sample", personName: "Maria Lopez", merchant: "Home Depot Pro", amount: 412.18, postedAt: `${TODAY}T10:12:00-04:00`, propertyCode: "NYC-MID", asks: ["receipt" as const] };

/** Receipt follow-ups: Autonomous (guardrails) or Fixed schedule (the cadence). */
function FollowUpSettings() {
  const { settings } = useAgents();
  const set = agentActions.settings;
  return (
    <Card className="flex flex-col gap-5" data-testid="followup-settings">
      <div>
        <CardTitle>Receipt follow-ups</CardTitle>
        <p className="mt-1 text-[0.8125rem] text-text-secondary">How the receipt agent reaches people.</p>
      </div>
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
            <p className="max-w-[46ch] rounded-[1rem] rounded-tl-[0.375rem] bg-surface-2 px-3.5 py-2.5 text-[0.8125rem] leading-relaxed text-text-primary" data-testid="tone-sample">
              {composeMessage(SAMPLE.personName, [SAMPLE], settings.tone)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Toggle checked={settings.escalate} label="May escalate" onChange={(v) => set({ escalate: v })} />
            <span className="text-[0.8125rem] text-text-primary">May let someone know when a receipt stays open near statement close:</span>
            <Select aria-label="Escalate to" className="h-8" value={settings.escalateTo} disabled={!settings.escalate} onChange={(e) => set({ escalateTo: e.target.value as "manager" | "finance" })}>
              <option value="manager">Their manager</option>
              <option value="finance">Finance (Amanda Yeung)</option>
            </Select>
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
    </Card>
  );
}

/** /agents: what ΛTMOS does on its own, each agent's mode, its month in numbers, and its decisions with reasons. */
export function AgentsView() {
  const followUps = useFollowUps();
  const txns = useCardTxns();
  const bills = useBills();
  const vendors = useVendors();
  const teams = useTeams();
  const { settings, modes } = useAgents();
  const stats = receiptAgentStats(followUps, MONTH);

  const receiptFeed: Decision[] = useMemo(
    () =>
      followUps
        .flatMap((f) => f.events.filter((e) => e.why).map((e) => ({ id: f.subject.id, at: e.at, title: `${e.label} · ${f.subject.merchant}, ${money(f.subject.amount)}`, why: e.why!, needsPerson: e.kind === "escalated", href: f.subject.kind === "txn" ? `/card/transactions?tab=all&range=90d&txn=${f.subject.id}` : `/expenses/${f.subject.id}` })))
        .sort((a, b) => b.at.localeCompare(a.at)),
    [followUps]
  );

  const teamName = (personId: string) => teams.teams.find((t) => t.id === teams.membership[personId])?.name;
  const monthTxns = txns.filter((t) => t.date.startsWith(MONTH));
  const coding = useMemo(() => codingDecisions(monthTxns, { mode: modes.coding, teamOf: teamName, approver: "Amanda Yeung" }), [monthTxns, modes.coding, teams]); // eslint-disable-line react-hooks/exhaustive-deps
  const codingAsked = coding.filter((d) => d.needsPerson).length;

  const vendorName = (id: string | null) => vendors.find((v) => v.id === id)?.name ?? "New vendor";
  const capture = useMemo(() => captureDecisions(bills, { mode: modes.capture, vendorName, monthPrefix: MONTH, schedules: RECURRING_BILLS }), [bills, modes.capture, vendors]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <PageBody>
      <PageHeader title="Agents" subtitle="What ΛTMOS handles on its own, and how it is going this month." />
      <NumberTile photo="sorbet" label="Receipts collected by ΛTMOS this month" value={String(stats.collected)} caption={`Median time to receipt ${formatHours(stats.medianHours).toLowerCase()} · ${pct(stats.noHumanShare)} with no one else involved`} />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <AgentCard
          id="receipts"
          icon={Receipt}
          name="Receipt follow-ups"
          description="Asks for what's missing at the moment each person usually replies, on the channel they answer fastest, and stops the moment it arrives."
          mode={settings.mode}
          onMode={(mode) => agentActions.settings({ mode })}
          fixedLabel="Fixed schedule"
          stats={[
            { label: "Receipts collected", value: String(stats.collected) },
            { label: "Median time to receipt", value: formatHours(stats.medianHours) },
            { label: "Messages per receipt", value: stats.messagesPerReceipt === null ? "—" : stats.messagesPerReceipt.toFixed(1) },
            { label: "No one else involved", value: pct(stats.noHumanShare) },
            { label: "Matched from forwarded email", value: String(stats.forwarded) },
          ]}
          feed={receiptFeed}
          feedSummary={`${plural(stats.waiting, "receipt")} being collected · last: ${receiptFeed[0] ? `${receiptFeed[0].why}, ${formatAgentDay(receiptFeed[0].at)} ${formatAgentTime(receiptFeed[0].at)}` : "—"}`}
        />
        <AgentCard
          id="coding"
          icon={Tags}
          name="USALI coding"
          description={`Codes each card charge from the merchant, receipt line items, past coding and the cardholder's team; asks a person only for real judgment calls, like repairs above the ${money(CAPITALIZATION_THRESHOLD)} capitalization threshold.`}
          mode={modes.coding}
          onMode={(m) => agentActions.mode("coding", m)}
          fixedLabel="Fixed rules"
          stats={[
            { label: "Coded this month", value: String(coding.length - codingAsked) },
            { label: "Asked a person", value: String(codingAsked) },
            { label: "No one else involved", value: coding.length ? pct((coding.length - codingAsked) / coding.length) : "—" },
          ]}
          feed={coding}
          feedSummary={`${plural(codingAsked, "judgment call")} with Amanda Yeung · ${coding.length - codingAsked} coded on its own`}
        />
        <AgentCard
          id="capture"
          icon={FileInput}
          name="Invoice capture"
          description="Reads invoices sent to the AP inbox into drafts: matches the vendor, holds duplicates and attaches recurring schedules."
          mode={modes.capture}
          onMode={(m) => agentActions.mode("capture", m)}
          fixedLabel="Fixed rules"
          stats={[
            { label: "Drafts this month", value: String(capture.length) },
            { label: "Held for a person", value: String(capture.filter((d) => d.needsPerson).length) },
            { label: "On a recurring schedule", value: String(capture.filter((d) => d.why.startsWith("Attached")).length) },
          ]}
          feed={capture}
          feedSummary={`${plural(capture.length, "invoice")} read from email · ${capture.filter((d) => d.needsPerson).length} held`}
        />
      </div>
      <FollowUpSettings />
    </PageBody>
  );
}

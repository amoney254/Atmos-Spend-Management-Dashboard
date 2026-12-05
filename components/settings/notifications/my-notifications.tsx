"use client";

import { useEffect, useState } from "react";
import { Copy } from "lucide-react";
import { Card } from "@/components/primitives/card";
import { Button } from "@/components/primitives/button";
import { Pill } from "@/components/primitives/pill";
import { Checkbox } from "@/components/primitives/checkbox";
import { Radio } from "@/components/primitives/radio";
import { Toggle } from "@/components/primitives/toggle";
import { Field, Input, Select } from "@/components/primitives/input";
import { Modal } from "@/components/primitives/modal";
import { Drawer } from "@/components/primitives/drawer";
import { NOTIFICATION_CATEGORIES, type Channel, type NotificationEvent } from "@/lib/config/notification-events";
import { ATMOS_SMS_NUMBER, CHANNEL_CONTACTS, DAILY_DIGEST_SECTIONS, RECEIPTS_EMAIL_ADDRESS, WEEKLY_SECTIONS, notificationRoleOf } from "@/lib/seed/notifications";
import { cellState, discardMyPrefs, editMyPrefs, eventsForUser, saveMyPrefs, setMyChannel, useCompanyDefaults, useMyPrefs } from "@/lib/notifications-store";
import { PROPERTIES } from "@/lib/data/properties";
import { actorName } from "@/lib/data/users";
import { toast } from "@/lib/stores/toast-store";
import type { PropertyCode, User } from "@/lib/types";
import { EventTable } from "./event-table";
import { DigestPreview } from "./digest-preview";
import { ApprovalMessagePreview } from "./approval-message";
import { TeamsConnectModal } from "./teams-connect";

export const TIME_OPTIONS = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);
export function timeLabel(t: string) {
  const h = Number(t.slice(0, 2));
  return `${h % 12 === 0 ? 12 : h % 12}:${t.slice(3)} ${h < 12 ? "AM" : "PM"}`;
}
const TIME_ZONES = ["America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles"];
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const STATES = [...new Set(PROPERTIES.map((p) => p.state))].sort();

export function SaveBar({ dirty, onDiscard, onSave }: { dirty: boolean; onDiscard: () => void; onSave: () => void }) {
  // Leaving the page with unsaved changes asks first.
  useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest("a[href]");
      if (a && !window.confirm("Leave without saving? Your notification changes will be lost.")) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty]);
  if (!dirty) return null;
  return (
    <div role="region" aria-label="Unsaved changes" className="sticky bottom-0 z-30 -mx-6 flex items-center justify-between gap-3 border-t border-border bg-surface-elevated px-6 py-3 shadow-card">
      <span className="text-[0.8125rem] text-text-primary">Unsaved changes</span>
      <div className="flex gap-2">
        <Button onClick={onDiscard}>Discard</Button>
        <Button variant="primary" onClick={onSave}>
          Save changes
        </Button>
      </div>
    </div>
  );
}

function CopyValue({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg bg-surface-2 px-3 py-2 text-[0.8125rem]">
      <span>
        <span className="block text-[max(11px,0.75rem)] text-text-tertiary">{label}</span>
        <span className="font-mono text-text-primary">{value}</span>
      </span>
      <Button
        size="sm"
        variant="ghost"
        aria-label={`Copy ${label}`}
        onClick={() => {
          void navigator.clipboard?.writeText(value).catch(() => undefined);
          toast(`${label} copied.`);
        }}
      >
        <Copy size="0.8125rem" />
      </Button>
    </div>
  );
}

function ChannelRow({ name, detail, children }: { name: string; detail: React.ReactNode; children?: React.ReactNode }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3 text-[0.8125rem] first:border-t-0" data-testid={`channel-${name}`}>
      <span className="min-w-0">
        <span className="block font-normal text-text-primary">{name}</span>
        <span className="block text-[max(11px,0.75rem)] text-text-secondary">{detail}</span>
      </span>
      <span className="flex flex-wrap items-center gap-2">{children}</span>
    </li>
  );
}

export function MyNotifications({ user }: { user: User }) {
  const { current: prefs, dirty } = useMyPrefs(user.id);
  const { saved: company } = useCompanyDefaults();
  const role = notificationRoleOf(user.role);
  const isAdmin = user.role === "Admin" || user.role === "CFO";
  const events = eventsForUser(user.id);
  const [changing, setChanging] = useState(false);
  const [newNumber, setNewNumber] = useState("");
  const [preview, setPreview] = useState(false);
  const [teamsModal, setTeamsModal] = useState(false);
  const contact = CHANNEL_CONTACTS[user.id] ?? { smsLast4: "0000", pushDevices: [] };
  const test = (channel: string) => () => toast(`Test notification sent by ${channel}.`);
  const edit = (patch: (p: typeof prefs) => typeof prefs) => editMyPrefs(user.id, patch);
  const cell = (e: NotificationEvent, c: Channel) => cellState(prefs, company, role, e, c);
  const scopeAll = prefs.propertyScope === "all";
  const selected = scopeAll ? [] : (prefs.propertyScope as PropertyCode[]);
  const visibleProps = user.scope === "all" ? PROPERTIES : PROPERTIES.filter((p) => (user.scope as string[]).includes(p.code));

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-[1.0625rem] font-semibold text-text-primary">Your notifications</h2>
        <p className="text-[max(11px,0.75rem)] text-text-tertiary">
          {user.name} · {user.title}
        </p>
      </div>

      <Card className="p-0">
        <h3 className="px-5 pt-5 text-[0.8125rem] font-normal">Channels</h3>
        <ul className="mt-3">
          <ChannelRow name="Email" detail={user.email}>
            <Pill tone="positive">Verified</Pill>
            <Button size="sm" onClick={test("email")}>
              Send test
            </Button>
          </ChannelRow>
          <ChannelRow name="SMS" detail={`(•••) •••-${contact.smsLast4}`}>
            <Pill tone="positive">Verified</Pill>
            <Button size="sm" onClick={test("SMS")} disabled={!company.allowedChannels.sms}>
              Send test
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setChanging(true)}>
              Change number
            </Button>
          </ChannelRow>
          <ChannelRow name="Push" detail={`ΛTMOS app · ${contact.pushDevices.length} ${contact.pushDevices.length === 1 ? "device" : "devices"}${contact.pushDevices.length ? ` (${contact.pushDevices.join(", ")})` : ""}`}>
            <Button size="sm" onClick={test("push")} disabled={!contact.pushDevices.length}>
              Send test
            </Button>
          </ChannelRow>
          <ChannelRow name="Slack" detail={company.slack.connected ? `${company.slack.workspace} · connected by ${actorName(company.slack.connectedBy ?? "")}` : "Not connected"}>
            <span className="text-[max(11px,0.75rem)] text-text-tertiary">DM to you</span>
            <Button size="sm" onClick={test("Slack")} disabled={!company.slack.connected}>
              Send test
            </Button>
          </ChannelRow>
          <ChannelRow name="Microsoft Teams" detail={company.teams.connected ? `${company.teams.workspace} · connected by ${actorName(company.teams.connectedBy ?? "")}` : "Not connected"}>
            {company.teams.connected ? (
              <>
                <span className="text-[max(11px,0.75rem)] text-text-tertiary">Messages you directly in Teams</span>
                <Button size="sm" onClick={test("Microsoft Teams")}>
                  Send test
                </Button>
              </>
            ) : (
              <>
                <Pill>Not connected</Pill>
                {isAdmin ? (
                  <Button size="sm" onClick={() => setTeamsModal(true)}>
                    Connect
                  </Button>
                ) : (
                  <span className="text-[max(11px,0.75rem)] text-text-tertiary">Ask an admin to connect Microsoft Teams</span>
                )}
              </>
            )}
          </ChannelRow>
          <ChannelRow name="In-app" detail="Always available in the bell at the top of ΛTMOS" />
        </ul>
      </Card>

      <Card className="p-5">
        <h3 className="text-[0.8125rem] font-normal">Notify me about</h3>
        <p className="mt-0.5 text-[max(11px,0.75rem)] text-text-tertiary">Applies to every property-specific event.</p>
        <div className="mt-3 flex flex-col gap-2">
          <Radio name="notify-scope" value="all" checked={scopeAll} onChange={() => edit((p) => ({ ...p, propertyScope: "all" }))} label={`All properties I have access to (${visibleProps.length})`} />
          <Radio name="notify-scope" value="selected" checked={!scopeAll} onChange={() => edit((p) => ({ ...p, propertyScope: [visibleProps[0].code] }))} label="Selected properties" />
        </div>
        {!scopeAll && (
          <div className="mt-3 grid grid-cols-1 gap-4 rounded-lg bg-surface-2 p-4 sm:grid-cols-2 lg:grid-cols-3" role="group" aria-label="Properties">
            {STATES.filter((st) => visibleProps.some((p) => p.state === st)).map((st) => (
              <fieldset key={st} className="flex flex-col gap-1.5">
                <legend className="mb-1 text-[max(11px,0.75rem)] font-normal text-text-tertiary">{st}</legend>
                {visibleProps
                  .filter((p) => p.state === st)
                  .map((p) => (
                    <Checkbox key={p.code} label={p.name} checked={selected.includes(p.code)} onChange={(on) => edit((x) => ({ ...x, propertyScope: on ? [...selected, p.code] : selected.filter((c) => c !== p.code) }))} />
                  ))}
              </fieldset>
            ))}
          </div>
        )}
      </Card>

      {NOTIFICATION_CATEGORIES.map((cat) => (
        <EventTable
          key={cat}
          category={cat}
          events={events.filter((e) => e.category === cat)}
          cell={cell}
          onToggle={(e, c, on) => setMyChannel(user.id, e.id, c, on)}
          onToggleColumn={(evs, c, on) => edit((p) => ({ ...p, channels: { ...p.channels, ...Object.fromEntries(evs.map((e) => [e.id, { ...p.channels[e.id], [c]: on }])) } }))}
          thresholds={prefs.thresholds}
          onThreshold={(key, v) => edit((p) => ({ ...p, thresholds: { ...p.thresholds, [key]: v } }))}
        />
      ))}

      <Card className="p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-[0.8125rem] font-normal">Complete items by replying</h3>
            <p className="mt-0.5 max-w-xl text-[max(11px,0.75rem)] text-text-tertiary">Reply to a receipt or policy reminder by SMS, email, Slack or {company.teams.connected ? "Microsoft Teams" : "Teams"}. A photo attaches as the receipt; text becomes the memo.</p>
          </div>
          <Toggle checked={prefs.replyToComplete} label="Complete items by replying" onChange={(on) => edit((p) => ({ ...p, replyToComplete: on }))} />
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          <CopyValue label="Receipts email address" value={RECEIPTS_EMAIL_ADDRESS} />
          <CopyValue label="SMS number" value={ATMOS_SMS_NUMBER} />
        </div>
        <p className="mt-4 flex flex-wrap items-center gap-1.5 text-[0.8125rem] text-text-primary">
          First reminder after
          <Input aria-label="First reminder after days" inputMode="numeric" className="h-7 w-12 py-0 text-center" value={String(prefs.reminders.firstAfterDays)} onChange={(e) => edit((p) => ({ ...p, reminders: { ...p.reminders, firstAfterDays: Number(e.target.value.replace(/\D/g, "")) || 0 } }))} />
          day, then every
          <Input aria-label="Remind every days" inputMode="numeric" className="h-7 w-12 py-0 text-center" value={String(prefs.reminders.everyDays)} onChange={(e) => edit((p) => ({ ...p, reminders: { ...p.reminders, everyDays: Number(e.target.value.replace(/\D/g, "")) || 0 } }))} />
          days, up to
          <Input aria-label="Maximum reminders" inputMode="numeric" className="h-7 w-12 py-0 text-center" value={String(prefs.reminders.max)} onChange={(e) => edit((p) => ({ ...p, reminders: { ...p.reminders, max: Number(e.target.value.replace(/\D/g, "")) || 0 } }))} />
          reminders.
        </p>
      </Card>

      <Card className="p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-[0.8125rem] font-normal">Quiet hours</h3>
            <p className="mt-0.5 text-[max(11px,0.75rem)] text-text-tertiary">Holds SMS, push, Slack and Teams until quiet hours end. Urgent events are still sent. Email and in-app are not affected.</p>
          </div>
          <Toggle checked={prefs.quietHours.enabled} label="Quiet hours" onChange={(on) => edit((p) => ({ ...p, quietHours: { ...p.quietHours, enabled: on } }))} />
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="Start" htmlFor="qh-start">
            <Select id="qh-start" disabled={!prefs.quietHours.enabled} value={prefs.quietHours.start} onChange={(e) => edit((p) => ({ ...p, quietHours: { ...p.quietHours, start: e.target.value } }))}>
              {TIME_OPTIONS.map((t) => (
                <option key={t} value={t}>
                  {timeLabel(t)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="End" htmlFor="qh-end">
            <Select id="qh-end" disabled={!prefs.quietHours.enabled} value={prefs.quietHours.end} onChange={(e) => edit((p) => ({ ...p, quietHours: { ...p.quietHours, end: e.target.value } }))}>
              {TIME_OPTIONS.map((t) => (
                <option key={t} value={t}>
                  {timeLabel(t)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Time zone" htmlFor="qh-tz">
            <Select id="qh-tz" disabled={!prefs.quietHours.enabled} value={prefs.quietHours.timeZone} onChange={(e) => edit((p) => ({ ...p, quietHours: { ...p.quietHours, timeZone: e.target.value } }))}>
              {TIME_ZONES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </Card>

      <Card className="p-5">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-[0.8125rem] font-normal">Summaries</h3>
          <Button size="sm" onClick={() => setPreview(true)}>
            Preview digest
          </Button>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <span>
                <span className="block text-[0.8125rem] text-text-primary">Daily digest</span>
                <span className="block text-[max(11px,0.75rem)] text-text-tertiary">By email, Slack{company.teams.connected ? " and Microsoft Teams" : ""}</span>
              </span>
              <Toggle checked={prefs.digest.daily.enabled} label="Daily digest" onChange={(on) => edit((p) => ({ ...p, digest: { ...p.digest, daily: { ...p.digest.daily, enabled: on } } }))} />
            </div>
            <Field label="Time" htmlFor="dd-time">
              <Select id="dd-time" value={prefs.digest.daily.time} onChange={(e) => edit((p) => ({ ...p, digest: { ...p.digest, daily: { ...p.digest.daily, time: e.target.value } } }))}>
                {TIME_OPTIONS.map((t) => (
                  <option key={t} value={t}>
                    {timeLabel(t)}
                  </option>
                ))}
              </Select>
            </Field>
            <fieldset className="flex flex-col gap-1.5">
              <legend className="mb-1 text-[max(11px,0.75rem)] text-text-secondary">Sections</legend>
              {DAILY_DIGEST_SECTIONS.map((s) => (
                <Checkbox key={s} label={s} checked={prefs.digest.daily.sections.includes(s)} onChange={(on) => edit((p) => ({ ...p, digest: { ...p.digest, daily: { ...p.digest.daily, sections: on ? [...p.digest.daily.sections, s] : p.digest.daily.sections.filter((x) => x !== s) } } }))} />
              ))}
            </fieldset>
          </div>
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <span>
                <span className="block text-[0.8125rem] text-text-primary">Weekly summary</span>
                <span className="block text-[max(11px,0.75rem)] text-text-tertiary">By email, Slack{company.teams.connected ? " and Microsoft Teams" : ""}</span>
              </span>
              <Toggle checked={prefs.digest.weekly.enabled} label="Weekly summary" onChange={(on) => edit((p) => ({ ...p, digest: { ...p.digest, weekly: { ...p.digest.weekly, enabled: on } } }))} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Day" htmlFor="ws-day">
                <Select id="ws-day" value={prefs.digest.weekly.day} onChange={(e) => edit((p) => ({ ...p, digest: { ...p.digest, weekly: { ...p.digest.weekly, day: e.target.value } } }))}>
                  {DAYS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Time" htmlFor="ws-time">
                <Select id="ws-time" value={prefs.digest.weekly.time} onChange={(e) => edit((p) => ({ ...p, digest: { ...p.digest, weekly: { ...p.digest.weekly, time: e.target.value } } }))}>
                  {TIME_OPTIONS.map((t) => (
                    <option key={t} value={t}>
                      {timeLabel(t)}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <ul className="flex list-disc flex-col gap-1 pl-4 text-[max(11px,0.75rem)] text-text-secondary">
              {WEEKLY_SECTIONS.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          </div>
        </div>
      </Card>

      <SaveBar
        dirty={dirty}
        onDiscard={discardMyPrefs}
        onSave={() => {
          saveMyPrefs(user.id);
          toast("Notification preferences saved.");
        }}
      />

      <Modal
        open={changing}
        onClose={() => setChanging(false)}
        title="Change number"
        footer={
          <>
            <Button onClick={() => setChanging(false)}>Cancel</Button>
            <Button
              variant="primary"
              disabled={newNumber.replace(/\D/g, "").length < 10}
              onClick={() => {
                toast("Verification code sent to the new number.");
                setChanging(false);
                setNewNumber("");
              }}
            >
              Send code
            </Button>
          </>
        }
      >
        <Field label="Mobile number" htmlFor="sms-new">
          <Input id="sms-new" data-autofocus inputMode="tel" value={newNumber} onChange={(e) => setNewNumber(e.target.value)} placeholder="(555) 555-0100" />
        </Field>
      </Modal>
      <Drawer open={preview} onClose={() => setPreview(false)} title="Notification preview" width={560}>
        <div className="flex flex-col gap-6">
          <ApprovalMessagePreview userId={user.id} teamsConnected={company.teams.connected} />
          <div>
            <h3 className="mb-3 text-[0.8125rem] font-normal text-text-primary">Daily digest</h3>
            <DigestPreview user={user} sections={prefs.digest.daily.sections} />
          </div>
        </div>
      </Drawer>
      <TeamsConnectModal open={teamsModal} onClose={() => setTeamsModal(false)} />
    </div>
  );
}

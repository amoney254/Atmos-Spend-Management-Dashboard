"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Card } from "@/components/primitives/card";
import { Button } from "@/components/primitives/button";
import { Pill } from "@/components/primitives/pill";
import { Toggle } from "@/components/primitives/toggle";
import { Tooltip } from "@/components/primitives/tooltip";
import { Drawer } from "@/components/primitives/drawer";
import { Field, Select, Textarea } from "@/components/primitives/input";
import { Checkbox } from "@/components/primitives/checkbox";
import { CATEGORY_LABEL, CHANNELS, CHANNEL_LABEL, NOTIFICATION_CATEGORIES, NOTIFICATION_EVENTS, NOTIFICATION_ROLES, REQUIRED_CHANNELS, eventById, eventsForRole, type NotificationEvent, type NotificationRole } from "@/lib/config/notification-events";
import { REGION_PROPERTIES, SLACK_CHANNELS, TEAMS_CHANNELS, type RoutingRule } from "@/lib/seed/notifications";
import { addRoutingRule, applyRoleDefaults, channelBlock, companyRequires, discardCompany, editCompany, roleUsers, saveCompany, setRoutingActive, useCompanyDefaults } from "@/lib/notifications-store";
import { PROPERTIES } from "@/lib/data/properties";
import { toast } from "@/lib/stores/toast-store";
import type { PropertyCode } from "@/lib/types";
import { EventTable } from "./event-table";
import { SaveBar } from "./my-notifications";
import { TeamsConnectModal } from "./teams-connect";

/** "Bill waiting for approval" or a category name. */
export function routingTargetLabel(target: string): string {
  if (target.startsWith("category:")) return `All ${CATEGORY_LABEL[target.slice(9) as keyof typeof CATEGORY_LABEL]} events`;
  return eventById(target).label.replace("{threshold}", "").replace(" for your approval", " for approval").replace(" or new vendor waiting for approval", "").trim();
}

function scopeLabel(scope: RoutingRule["propertyScope"], groups?: Record<string, PropertyCode[]>) {
  if (scope === "all") return "All properties";
  if (groups) for (const [name, codes] of Object.entries(groups)) if (codes.length === scope.length && codes.every((c) => scope.includes(c))) return `${name} properties`;
  return scope.join(", ");
}

export function RoutingCard({ kind, title, rules, channels, description, groups }: { kind: "slack" | "teams"; title: string; rules: RoutingRule[]; channels: string[]; description: string; groups?: Record<string, PropertyCode[]> }) {
  const [adding, setAdding] = useState(false);
  const [target, setTarget] = useState("bill-approval");
  const [props, setProps] = useState<PropertyCode[] | "all">("all");
  const [channel, setChannel] = useState(channels[0]);
  const [message, setMessage] = useState("Test message from ΛTMOS.");
  const label = kind === "slack" ? "Slack channel" : "Teams channel";
  return (
    <Card className="p-0" data-testid={`${kind}-routing`}>
      <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5">
        <div>
          <h3 className="text-[0.8125rem] font-normal">{title}</h3>
          <p className="mt-0.5 text-[max(11px,0.75rem)] text-text-tertiary">{description}</p>
        </div>
        <Button size="sm" onClick={() => setAdding(true)}>
          <Plus size="0.8125rem" />
          Add rule
        </Button>
      </div>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-[0.8125rem]" aria-label={`${title} rules`}>
          <thead>
            <tr className="border-b border-border text-left text-[max(11px,0.75rem)] font-normal text-text-tertiary">
              <th scope="col" className="px-5 py-2.5 font-normal">Event or category</th>
              <th scope="col" className="px-4 py-2.5 font-normal">Properties</th>
              <th scope="col" className="px-4 py-2.5 font-normal">{label}</th>
              <th scope="col" className="px-4 py-2.5 font-normal">Active</th>
            </tr>
          </thead>
          <tbody>
            {rules.map((r) => (
              <tr key={r.id} className="border-b border-border last:border-b-0" data-testid={`${kind}-rule`}>
                <td className="px-5 py-3 text-text-primary">{routingTargetLabel(r.target)}</td>
                <td className="px-4 py-3 text-text-secondary">{scopeLabel(r.propertyScope, groups)}</td>
                <td className="px-4 py-3 font-mono text-[max(11px,0.75rem)] text-text-primary">{r.channel}</td>
                <td className="px-4 py-3">
                  <Toggle checked={r.active} label={`${routingTargetLabel(r.target)} to ${r.channel}`} onChange={(on) => setRoutingActive(kind, r.id, on)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Drawer open={adding} onClose={() => setAdding(false)} title={`Add ${kind === "slack" ? "Slack" : "Teams"} routing rule`}>
        <div className="flex flex-col gap-4">
          <Field label="Event or category" htmlFor={`${kind}-target`}>
            <Select id={`${kind}-target`} value={target} onChange={(e) => setTarget(e.target.value)}>
              <optgroup label="Category">
                {NOTIFICATION_CATEGORIES.filter((c) => c !== "required").map((c) => (
                  <option key={c} value={`category:${c}`}>
                    All {CATEGORY_LABEL[c]} events
                  </option>
                ))}
              </optgroup>
              <optgroup label="Event">
                {NOTIFICATION_EVENTS.filter((e) => !e.required).map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.label.replace("{threshold}", "…")}
                  </option>
                ))}
              </optgroup>
            </Select>
          </Field>
          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1 text-[max(11px,0.75rem)] text-text-secondary">Properties</legend>
            <Checkbox label="All properties" checked={props === "all"} onChange={(on) => setProps(on ? "all" : [])} />
            {props !== "all" && (
              <div className="grid grid-cols-2 gap-1.5 pl-6">
                {PROPERTIES.map((p) => (
                  <Checkbox key={p.code} label={p.name} checked={props.includes(p.code)} onChange={(on) => setProps(on ? [...props, p.code] : props.filter((c) => c !== p.code))} />
                ))}
              </div>
            )}
          </fieldset>
          <Field label={label} htmlFor={`${kind}-channel`}>
            <Select id={`${kind}-channel`} value={channel} onChange={(e) => setChannel(e.target.value)}>
              {channels.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Test message" htmlFor={`${kind}-test`}>
            <Textarea id={`${kind}-test`} value={message} onChange={(e) => setMessage(e.target.value)} />
          </Field>
          <div className="flex justify-between gap-2 border-t border-border pt-4">
            <Button onClick={() => toast(`Test message posted to ${channel}.`)} disabled={!message.trim()}>
              Send test message
            </Button>
            <div className="flex gap-2">
              <Button onClick={() => setAdding(false)}>Cancel</Button>
              <Button
                variant="primary"
                disabled={props !== "all" && props.length === 0}
                onClick={() => {
                  addRoutingRule(kind, { target, propertyScope: props, channel, active: true });
                  toast(`Rule added. ${routingTargetLabel(target)} posts to ${channel}.`);
                  setAdding(false);
                }}
              >
                Add rule
              </Button>
            </div>
          </div>
        </div>
      </Drawer>
    </Card>
  );
}

export function CompanyDefaults() {
  const { current: company, dirty } = useCompanyDefaults();
  const [role, setRole] = useState<NotificationRole>("General Manager");
  const [teamsModal, setTeamsModal] = useState(false);
  const events = eventsForRole(role);
  const users = roleUsers(role);
  const matrix = company.defaultsByRole[role];
  const cell = (e: NotificationEvent, c: (typeof CHANNELS)[number]) => {
    if (REQUIRED_CHANNELS.includes(c) && (e.required || companyRequires(company, role, e.id))) return { checked: true, disabled: true, locked: true, reason: e.required ? "Required. This notice can't be turned off." : "Required by Hotelify Group" };
    const block = channelBlock(company, c);
    if (block) return { checked: false, disabled: true, locked: false, reason: block };
    return { checked: !!matrix[e.id]?.[c], disabled: false, locked: false };
  };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-[1.0625rem] font-semibold text-text-primary">Company defaults</h2>
        <p className="text-[max(11px,0.75rem)] text-text-tertiary">Hotelify Group · applies to every user</p>
      </div>
      <Card className="p-5">
        <h3 className="text-[0.8125rem] font-normal">Allowed channels</h3>
        <p className="mt-0.5 text-[max(11px,0.75rem)] text-text-tertiary">A channel turned off here is off for everyone.</p>
        <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {CHANNELS.map((c) => (
            <li key={c} className="flex items-center justify-between gap-3 rounded-lg border border-border px-4 py-3 text-[0.8125rem]">
              <span>{c === "teams" ? "Microsoft Teams" : CHANNEL_LABEL[c]}</span>
              {c === "inApp" ? <span className="text-[max(11px,0.75rem)] text-text-tertiary">Always on</span> : <Toggle checked={company.allowedChannels[c]} label={`Allow ${CHANNEL_LABEL[c]}`} onChange={(on) => editCompany((x) => ({ ...x, allowedChannels: { ...x.allowedChannels, [c]: on } }))} />}
            </li>
          ))}
        </ul>
      </Card>

      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="text-[0.8125rem] font-normal">Defaults by role</h3>
            <p className="mt-0.5 text-[max(11px,0.75rem)] text-text-tertiary">Channels new users of a role start with. Required makes an event mandatory for that role.</p>
          </div>
          <Field label="Role" htmlFor="cd-role">
            <Select id="cd-role" value={role} onChange={(e) => setRole(e.target.value as NotificationRole)}>
              {NOTIFICATION_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        {NOTIFICATION_CATEGORIES.map((cat) => (
          <EventTable
            key={cat}
            category={cat}
            events={events.filter((e) => e.category === cat)}
            cell={cell}
            onToggle={(e, c, on) => editCompany((x) => ({ ...x, defaultsByRole: { ...x.defaultsByRole, [role]: { ...x.defaultsByRole[role], [e.id]: { ...x.defaultsByRole[role][e.id], [c]: on } } } }))}
            onToggleColumn={(evs, c, on) => editCompany((x) => ({ ...x, defaultsByRole: { ...x.defaultsByRole, [role]: { ...x.defaultsByRole[role], ...Object.fromEntries(evs.map((e) => [e.id, { ...x.defaultsByRole[role][e.id], [c]: on }])) } } }))}
            thresholds={{}}
            required={{
              isOn: (e) => companyRequires(company, role, e.id),
              set: (e, on) => editCompany((x) => ({ ...x, requiredByCompany: { ...x.requiredByCompany, [role]: on ? [...(x.requiredByCompany[role] ?? []), e.id] : (x.requiredByCompany[role] ?? []).filter((id) => id !== e.id) } })),
            }}
          />
        ))}
        <div className="flex flex-wrap items-center justify-end gap-3">
          {users.customized.length > 0 && (
            <Tooltip title="Not changed" label={users.customized.map((u) => `${u.name} has customized their preferences`).join("\n")}>
              <span className="text-[max(11px,0.75rem)] text-text-tertiary underline decoration-dotted">{users.customized.length} customized</span>
            </Tooltip>
          )}
          <Button
            onClick={() => {
              const n = applyRoleDefaults(role);
              toast(`${role} defaults applied to ${n} ${n === 1 ? "user" : "users"}.`);
            }}
          >
            Apply to users who haven&apos;t changed their preferences ({users.untouched.length} users)
          </Button>
        </div>
      </div>

      <RoutingCard kind="slack" title="Slack channel routing" description={`Posts events to Slack channels in addition to personal notifications · ${company.slack.workspace}`} rules={company.slackRouting} channels={SLACK_CHANNELS} />

      {company.teams.connected && <RoutingCard kind="teams" title="Microsoft Teams channel routing" description={`Posts events to Teams channels in addition to personal notifications · ${company.teams.workspace}`} rules={company.teamsRouting} channels={TEAMS_CHANNELS} groups={REGION_PROPERTIES} />}
      {!company.teams.connected && (
        <Card className="flex flex-wrap items-center justify-between gap-4 p-5" data-testid="teams-card">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-[0.8125rem] font-normal">Microsoft Teams</h3>
              <Pill>Not connected</Pill>
            </div>
            <p className="mt-0.5 text-[max(11px,0.75rem)] text-text-tertiary">Connecting enables the Teams column for every user.</p>
          </div>
          <Button variant="primary" onClick={() => setTeamsModal(true)}>
            Connect Microsoft Teams
          </Button>
        </Card>
      )}

      <SaveBar
        dirty={dirty}
        onDiscard={discardCompany}
        onSave={() => {
          saveCompany();
          toast("Company notification defaults saved.");
        }}
      />
      <TeamsConnectModal open={teamsModal} onClose={() => setTeamsModal(false)} />
    </div>
  );
}

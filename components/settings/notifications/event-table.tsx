"use client";

import { Lock } from "lucide-react";
import { Card } from "@/components/primitives/card";
import { Checkbox } from "@/components/primitives/checkbox";
import { Pill } from "@/components/primitives/pill";
import { Tooltip } from "@/components/primitives/tooltip";
import { Input, Select } from "@/components/primitives/input";
import { Toggle } from "@/components/primitives/toggle";
import { CATEGORY_LABEL, CHANNELS, CHANNEL_LABEL, formatThreshold, type Channel, type NotificationCategory, type NotificationEvent, type Threshold } from "@/lib/config/notification-events";
import type { CellState } from "@/lib/notifications-store";

function ThresholdField({ t, value, onChange, eventLabel }: { t: Threshold; value: number; onChange: (v: number) => void; eventLabel: string }) {
  const label = `${eventLabel}${t.label ? `, ${t.label}` : ""} threshold`;
  if (t.options)
    return (
      <Select aria-label={label} value={String(value)} onChange={(e) => onChange(Number(e.target.value))} className="h-7 py-0 text-[max(11px,0.75rem)]">
        {t.options.map((o) => (
          <option key={o} value={o}>
            {formatThreshold(t, o)}
          </option>
        ))}
      </Select>
    );
  return (
    <span className="inline-flex items-center gap-1">
      {t.unit === "usd" && <span className="text-text-tertiary">$</span>}
      <Input aria-label={label} inputMode="numeric" value={value.toLocaleString("en-US")} onChange={(e) => onChange(Number(e.target.value.replace(/\D/g, "")) || 0)} className="h-7 w-24 py-0 text-[max(11px,0.75rem)] tabular-nums" />
    </span>
  );
}

/** The event label with its threshold rendered in place of {threshold}. */
export function EventLabel({ event, thresholds, onThreshold }: { event: NotificationEvent; thresholds: Record<string, number>; onThreshold?: (key: string, v: number) => void }) {
  const first = event.thresholds?.[0];
  const [before, after] = event.label.split("{threshold}");
  const value = (t: Threshold) => thresholds[t.key] ?? t.default;
  return (
    <span className="block">
      <span className="flex flex-wrap items-center gap-1.5 text-[0.8125rem] text-text-primary">
        {before}
        {first && event.label.includes("{threshold}") && (onThreshold ? <ThresholdField t={first} value={value(first)} onChange={(v) => onThreshold(first.key, v)} eventLabel={before.trim()} /> : formatThreshold(first, value(first)))}
        {after}
        {event.urgent && (
          <Tooltip label="Sent during quiet hours.">
            <Pill>Urgent</Pill>
          </Tooltip>
        )}
      </span>
      <span className="mt-0.5 block text-[max(11px,0.75rem)] text-text-tertiary">
        {event.description}
        {event.thresholds && !event.label.includes("{threshold}") && (
          <span className="mt-1 flex flex-wrap items-center gap-3">
            {event.thresholds.map((t) => (
              <span key={t.key} className="inline-flex items-center gap-1.5">
                {t.label}
                {onThreshold ? <ThresholdField t={t} value={value(t)} onChange={(v) => onThreshold(t.key, v)} eventLabel={before.trim()} /> : formatThreshold(t, value(t))}
              </span>
            ))}
          </span>
        )}
      </span>
    </span>
  );
}

function Cell({ state, label, onChange }: { state: CellState; label: string; onChange: (on: boolean) => void }) {
  const box = <Checkbox label={label} hideLabel checked={state.checked} disabled={state.disabled} onChange={onChange} />;
  if (!state.reason) return box;
  return (
    <Tooltip label={state.reason}>
      <span className="inline-flex items-center gap-1" data-testid={state.locked ? "locked-cell" : "disabled-cell"}>
        {box}
        {state.locked && <Lock size="0.6875rem" className="text-text-tertiary" aria-label="Locked" />}
      </span>
    </Tooltip>
  );
}

/** One Card per category: events by channel, with column checkboxes that act within this Card only. */
export function EventTable({
  category,
  events,
  cell,
  onToggle,
  onToggleColumn,
  thresholds,
  onThreshold,
  required,
}: {
  category: NotificationCategory;
  events: NotificationEvent[];
  cell: (event: NotificationEvent, channel: Channel) => CellState;
  onToggle: (event: NotificationEvent, channel: Channel, on: boolean) => void;
  /** Header checkbox: one change for every editable event in this Card. */
  onToggleColumn?: (events: NotificationEvent[], channel: Channel, on: boolean) => void;
  thresholds: Record<string, number>;
  onThreshold?: (key: string, v: number) => void;
  /** Company defaults: a Required toggle per event. */
  required?: { isOn: (e: NotificationEvent) => boolean; set: (e: NotificationEvent, on: boolean) => void };
}) {
  if (events.length === 0) return null;
  return (
    <Card className="p-0" data-testid={`category-${category}`}>
      <h3 className="px-5 pt-5 text-[0.8125rem] font-normal text-text-primary">{CATEGORY_LABEL[category]}</h3>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[45rem] text-[0.8125rem]" aria-label={`${CATEGORY_LABEL[category]} notifications`}>
          <thead>
            <tr className="border-b border-border text-[max(11px,0.75rem)] font-normal text-text-tertiary">
              <th scope="col" className="sticky left-0 z-[1] bg-surface-1 px-5 py-2.5 text-left font-normal">
                Event
              </th>
              {CHANNELS.map((c) => {
                const editable = events.filter((e) => !cell(e, c).disabled);
                const onCount = editable.filter((e) => cell(e, c).checked).length;
                const all = editable.length > 0 && onCount === editable.length;
                return (
                  <th key={c} scope="col" className="w-20 px-2 py-2.5 text-center font-normal">
                    <span className="flex flex-col items-center gap-1.5">
                      {CHANNEL_LABEL[c]}
                      <Checkbox label={`All ${CHANNEL_LABEL[c]} in ${CATEGORY_LABEL[category]}`} hideLabel checked={all} indeterminate={onCount > 0 && !all} disabled={editable.length === 0} onChange={() => (onToggleColumn ? onToggleColumn(editable, c, !all) : editable.forEach((e) => onToggle(e, c, !all)))} />
                    </span>
                  </th>
                );
              })}
              {required && (
                <th scope="col" className="w-24 px-2 py-2.5 text-center font-normal">
                  Required
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {events.map((e) => (
              <tr key={e.id} className="border-b border-border last:border-b-0" data-testid={`event-${e.id}`}>
                <th scope="row" className="sticky left-0 z-[1] min-w-[17.5rem] bg-surface-1 px-5 py-3 text-left font-normal">
                  <EventLabel event={e} thresholds={thresholds} onThreshold={onThreshold} />
                </th>
                {CHANNELS.map((c) => (
                  <td key={c} className="px-2 py-3 text-center">
                    <span className="inline-flex justify-center">
                      <Cell state={cell(e, c)} label={`${e.label.replace("{threshold}", "").trim()}: ${CHANNEL_LABEL[c]}`} onChange={(on) => onToggle(e, c, on)} />
                    </span>
                  </td>
                ))}
                {required && (
                  <td className="px-2 py-3 text-center">
                    <span className="inline-flex justify-center">{e.required ? <Lock size="0.75rem" className="text-text-tertiary" aria-label="Always required" /> : <Toggle checked={required.isOn(e)} label={`Require ${e.label.replace("{threshold}", "").trim()}`} onChange={(on) => required.set(e, on)} />}</span>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

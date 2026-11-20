"use client";

import { useRootScale } from "@/hooks/use-root-scale";

import { useState } from "react";
import Link from "next/link";
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from "recharts";
import { Drawer } from "@/components/primitives/drawer";
import { Button } from "@/components/primitives/button";
import { Field, Input, Select } from "@/components/primitives/input";
import { Modal } from "@/components/primitives/modal";
import { Pill } from "@/components/primitives/pill";
import { Toggle } from "@/components/primitives/toggle";
import { ChartTooltipBox } from "@/components/charts/chart-bits";
import { useChartColors } from "@/components/charts/use-chart-colors";
import { formatCurrency, formatDate, formatDateLong, formatTimestamp, money } from "@/lib/format";
import { endOfMonth } from "@/lib/dates";
import { TODAY } from "@/lib/seed/now";
import { USERS } from "@/lib/data/users";
import { FREQUENCY_LABEL } from "@/lib/logic/recurring";
import { toast } from "@/lib/stores/toast-store";
import { useCards } from "@/lib/stores/card-store";
import { addStipendRecipient, confirmRecurring, endStipend, markEnded, markNotRecurring, removeStipendRecipient, setCardFrozen, setPerChargeCap, setStipendAmount } from "@/lib/stores/recurring-store";
import type { RecurringCharge, RecurringItem } from "@/lib/types";
import { glLabel, isUnconfirmed, propertyLabel, shortProperty, sourceLabel } from "./recurring-bits";

const STATUS_LABEL: Record<RecurringCharge["status"], string> = { cleared: "Posted", pending: "Pending", declined: "Declined", paid: "Paid by ACH" };

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[8.75rem_minmax(0,1fr)] gap-3 py-1.5 text-[0.8125rem]">
      <dt className="text-text-tertiary">{label}</dt>
      <dd className="text-text-primary">{children}</dd>
    </div>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h3 className="mb-2 text-[0.8125rem] font-medium text-text-tertiary">{children}</h3>;
}

function ChargesChart({ item }: { item: RecurringItem }) {
  const scale = useRootScale();
  const colors = useChartColors();
  const data = item.chargesLast12Months.map((c) => ({ ...c, label: formatDate(c.date), change: item.priceChange && c.date === item.priceChange.date ? `${item.priceChange.to > item.priceChange.from ? "+" : "−"}${money(Math.abs(item.priceChange.to - item.priceChange.from))}` : "" }));
  return (
    <div
      className="h-[11.25rem]"
      role="img"
      data-testid="charges-chart"
      aria-label={`${item.name} charges, last 12 months: ${data.map((c) => `${c.label} ${money(c.amount)}${c.status === "declined" ? " declined" : ""}`).join("; ")}`}
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 20 * scale, right: 28 * scale, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke={colors.gridline} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: colors.axisText, fontSize: Math.max(11, 10 * scale) }} interval="preserveStartEnd" minTickGap={16} />
          <YAxis tickLine={false} axisLine={false} width={48 * scale} tick={{ fill: colors.axisText, fontSize: Math.max(11, 10 * scale) }} tickFormatter={(v) => formatCurrency(v, { compact: true })} />
          <RTooltip
            cursor={{ fill: colors.surface2 }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const c = payload[0].payload as (typeof data)[number];
              return <ChartTooltipBox title={formatDateLong(c.date)} rows={[{ label: STATUS_LABEL[c.status], value: money(c.amount), strong: true }, ...(c.declineReason ? [{ label: "Reason", value: c.declineReason }] : [])]} />;
            }}
          />
          <Bar dataKey="amount" maxBarSize={24} radius={[3, 3, 0, 0]} isAnimationActive={false}>
            {data.map((c) => (
              <Cell key={c.id} fill={c.status === "declined" ? "transparent" : colors.primary} stroke={c.status === "declined" ? colors.negative : undefined} strokeWidth={c.status === "declined" ? 1.5 : 0} />
            ))}
            <LabelList dataKey="change" position="top" fill={colors.textSecondary} fontSize={10} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function VirtualCardActions({ item }: { item: RecurringItem }) {
  const card = useCards().find((c) => c.id === item.cardId);
  const [cap, setCap] = useState(String(card?.perChargeCap ?? ""));
  if (!card) return null;
  const capValue = Number(cap);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Link href={`/card/cards/${card.id}`} className="inline-flex h-8 items-center rounded-lg border border-border-strong px-3 text-[0.8125rem] font-medium text-text-primary hover:bg-surface-2">
          Open card
        </Link>
        <span className="flex items-center gap-2 text-[0.8125rem] text-text-secondary">
          <Toggle checked={card.status === "frozen"} onChange={(v) => { setCardFrozen(item.id, v); toast(v ? `Froze card •••• ${card.last4}.` : `Unfroze card •••• ${card.last4}.`); }} label="Freeze card" />
          Freeze card
        </span>
      </div>
      <Field label="Change per-charge cap" htmlFor={`cap-${item.id}`} hint={`Current cap ${money(card.perChargeCap ?? 0)}`}>
        <div className="flex gap-2">
          <Input id={`cap-${item.id}`} type="number" min={1} step="0.01" inputMode="decimal" value={cap} onChange={(e) => setCap(e.target.value)} className="w-40" />
          <Button size="sm" disabled={!(capValue > 0) || capValue === card.perChargeCap} onClick={() => { setPerChargeCap(item.id, capValue); toast(`Per-charge cap on •••• ${card.last4} is ${money(capValue)}.`); }}>
            Save cap
          </Button>
        </div>
      </Field>
    </div>
  );
}

function PhysicalActions({ item, onClose }: { item: RecurringItem; onClose: () => void }) {
  if (isUnconfirmed(item)) {
    return (
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="primary" onClick={() => { confirmRecurring(item.id); toast(`${item.name} confirmed as recurring.`); }}>
          Confirm as recurring
        </Button>
        <Button size="sm" onClick={() => { markNotRecurring(item.id); toast(`${item.name} on •••• ${item.cardLast4} is no longer tracked as recurring.`); onClose(); }}>
          Not recurring
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap gap-2">
      <Link href={`/card/cards/${item.cardId}`} className="inline-flex h-8 items-center rounded-lg border border-border-strong px-3 text-[0.8125rem] font-medium text-text-primary hover:bg-surface-2">
        Open card
      </Link>
      {item.status !== "ended" && (
        <Button size="sm" onClick={() => { markEnded(item.id); toast(`${item.name} marked as ended.`); }}>
          Mark as ended
        </Button>
      )}
    </div>
  );
}

function StipendActions({ item }: { item: RecurringItem }) {
  const [amount, setAmount] = useState(String(item.perPersonAmount ?? ""));
  const [adding, setAdding] = useState("");
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [endDate, setEndDate] = useState(endOfMonth(TODAY));
  const ids = item.employeeIds ?? [];
  const value = Number(amount);
  const candidates = USERS.filter((u) => !ids.includes(u.id) && u.status === "active");
  if (item.status === "ended") return <p className="text-[0.8125rem] text-text-secondary">Ended {item.endedOn ? formatDateLong(item.endedOn) : ""}.</p>;
  return (
    <div className="flex flex-col gap-4">
      <Field label="Amount per person, monthly" htmlFor={`stipend-${item.id}`}>
        <div className="flex gap-2">
          <Input id={`stipend-${item.id}`} type="number" min={1} step="0.01" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className="w-40" />
          <Button size="sm" disabled={!(value > 0) || value === item.perPersonAmount} onClick={() => { setStipendAmount(item.id, value); toast(`${item.name} is ${money(value)} a person from the next batch.`); }}>
            Save amount
          </Button>
        </div>
      </Field>
      <div>
        <p className="mb-1.5 text-[max(11px,0.75rem)] text-text-tertiary">Recipients ({ids.length})</p>
        <ul className="flex flex-col divide-y divide-border rounded-lg border border-border" data-testid="stipend-recipients">
          {ids.map((id) => {
            const u = USERS.find((x) => x.id === id);
            return (
              <li key={id} className="flex items-center justify-between gap-3 px-3 py-1.5 text-[0.8125rem]">
                <span>
                  {u?.name ?? id} <span className="text-text-tertiary">· {u?.title}{Array.isArray(u?.scope) ? ` · ${shortProperty(u.scope[0])}` : ""}</span>
                </span>
                <Button size="sm" variant="ghost" aria-label={`Remove ${u?.name ?? id}`} onClick={() => removeStipendRecipient(item.id, id)}>
                  Remove
                </Button>
              </li>
            );
          })}
        </ul>
        <div className="mt-2 flex gap-2">
          <Select aria-label="Add recipient" value={adding} onChange={(e) => setAdding(e.target.value)} className="min-w-0 flex-1">
            <option value="">Add a recipient</option>
            {candidates.map((u) => (
              <option key={u.id} value={u.id}>{u.name} · {u.title}</option>
            ))}
          </Select>
          <Button size="sm" disabled={!adding} onClick={() => { addStipendRecipient(item.id, adding); setAdding(""); }}>
            Add
          </Button>
        </div>
      </div>
      <div>
        <Button size="sm" onClick={() => setConfirmEnd(true)}>End stipend</Button>
      </div>
      <Modal
        open={confirmEnd}
        onClose={() => setConfirmEnd(false)}
        title={`End ${item.name.toLowerCase()}`}
        footer={
          <>
            <Button onClick={() => setConfirmEnd(false)}>Cancel</Button>
            <Button variant="primary" disabled={!endDate} onClick={() => { endStipend(item.id, endDate); setConfirmEnd(false); toast(`${item.name} ends ${formatDateLong(endDate)}.`); }}>
              End stipend
            </Button>
          </>
        }
      >
        <p className="mb-3 text-[0.8125rem] text-text-secondary">No payments after the end date. {ids.length} people receive {money(item.perPersonAmount ?? 0)} a month today.</p>
        <Field label="End date" htmlFor={`end-${item.id}`}>
          <Input id={`end-${item.id}`} type="date" data-autofocus min={TODAY} value={endDate} onChange={(e) => setEndDate(e.target.value)} />
        </Field>
      </Modal>
    </div>
  );
}

export function RecurringDrawer({ item, onClose }: { item: RecurringItem | null; onClose: () => void }) {
  return (
    <Drawer open={!!item} onClose={onClose} title={item?.name ?? ""} subtitle={item ? sourceLabel(item) : undefined} width={480}>
      {item && <RecurringDetail key={item.id} item={item} onClose={onClose} />}
    </Drawer>
  );
}

function RecurringDetail({ item, onClose }: { item: RecurringItem; onClose: () => void }) {
  const charges = [...item.chargesLast12Months].sort((a, b) => b.date.localeCompare(a.date));
  const people = (item.employeeIds ?? []).map((id) => USERS.find((u) => u.id === id)?.name ?? id);
  return (
    <div className="flex flex-col gap-6" data-testid="recurring-detail">
      <div className="flex flex-wrap items-center gap-2">
        <Pill tone={item.status === "active" ? "positive" : "neutral"}>{item.status === "active" ? "Active" : item.status === "paused" ? "Paused" : "Ended"}</Pill>
        {item.priceChange && <Pill tone="warning">Price changed</Pill>}
        {item.missedCharge && <Pill tone="warning">Missed charge</Pill>}
        {isUnconfirmed(item) && <Pill>Detected</Pill>}
        {item.confirmedBy && <span className="text-[max(11px,0.75rem)] text-text-tertiary">Confirmed by {item.confirmedBy.name}, {formatDate(item.confirmedBy.at)}</span>}
      </div>
      <dl>
        <Fact label="Frequency">{FREQUENCY_LABEL[item.frequency]}</Fact>
        <Fact label="Typical amount">
          {item.amountType === "variable" ? `Variable · ${money(item.typicalAmount)} typical${item.amountRange ? `, ${money(item.amountRange.low)}–${money(item.amountRange.high)}` : ""}` : money(item.typicalAmount)}
          {item.source === "stipend" && <span className="text-text-tertiary"> · {money(item.perPersonAmount ?? 0)} a person</span>}
        </Fact>
        <Fact label="Property">
          {propertyLabel(item)}
          {item.allocation && (
            <ul className="mt-1 flex flex-col gap-0.5 text-[max(11px,0.75rem)] text-text-secondary">
              {item.allocation.splits.map((s) => (
                <li key={s.propertyCode} className="flex justify-between gap-3">
                  <span>{shortProperty(s.propertyCode)}</span>
                  <span className="tabular-nums">{money(s.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </Fact>
        <Fact label="GL account">{glLabel(item.glAccount)}</Fact>
        {item.source === "stipend" ? (
          <Fact label="Recipients">{people.length} people · paid by ACH in the first reimbursement batch of each month</Fact>
        ) : (
          <Fact label="Card">
            <Link href={`/card/cards/${item.cardId}`} className="underline underline-offset-2">{item.source === "virtual-card" ? "Virtual" : "Physical"} card •••• {item.cardLast4}</Link>
            <span className="text-text-tertiary"> · {item.cardholderName}</span>
          </Fact>
        )}
        <Fact label="First charge">{formatDateLong(item.firstChargeDate)}</Fact>
        {item.priceChange && <Fact label="Price change">{money(item.priceChange.from)} → {money(item.priceChange.to)} on {formatDate(item.priceChange.date)}</Fact>}
        {item.missedCharge && <Fact label="Missed charge">Expected {formatDate(item.missedCharge.expectedDate)}, no charge since</Fact>}
        <Fact label="Next expected">{item.status === "ended" ? "None, ended" : `${formatDate(item.nextExpected.date)} · ${money(item.nextExpected.amount)}`}</Fact>
        <Fact label="Last 12 months">{money(item.total12Months)}</Fact>
      </dl>
      <section>
        <SectionTitle>Charges, last 12 months</SectionTitle>
        <ChargesChart item={item} />
      </section>
      <section>
        <table className="w-full text-[0.8125rem]" aria-label="Charges">
          <thead>
            <tr className="border-b border-border text-left text-[max(11px,0.75rem)] font-normal text-text-tertiary">
              <th scope="col" className="py-2 font-medium">Date</th>
              <th scope="col" className="py-2 text-right font-medium">Amount</th>
              <th scope="col" className="py-2 pl-4 font-medium">Status</th>
              <th scope="col" className="py-2 font-medium">Receipt</th>
            </tr>
          </thead>
          <tbody>
            {charges.map((c) => (
              <tr key={c.id} className="border-b border-border">
                <td className="py-1.5">{formatDate(c.date)}</td>
                <td className="py-1.5 text-right tabular-nums">{money(c.amount)}</td>
                <td className={`py-1.5 pl-4 ${c.status === "declined" ? "text-negative" : ""}`}>{STATUS_LABEL[c.status]}</td>
                <td className="py-1.5 text-text-secondary">{item.source === "stipend" ? "Not required" : c.status === "declined" ? "—" : c.receipt ? (item.source === "virtual-card" ? "Vendor email" : "Attached") : "Missing"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section>
        <SectionTitle>Actions</SectionTitle>
        {item.source === "virtual-card" && <VirtualCardActions item={item} />}
        {item.source === "physical-card" && <PhysicalActions item={item} onClose={onClose} />}
        {item.source === "stipend" && <StipendActions item={item} />}
      </section>
      <section>
        <SectionTitle>History</SectionTitle>
        <ol className="flex flex-col gap-2 text-[0.8125rem]" data-testid="recurring-history">
          {[...item.history].reverse().map((h, i) => (
            <li key={`${h.at}-${i}`} className="flex flex-col">
              <span className="text-text-primary">{h.text}</span>
              <span className="text-[max(11px,0.75rem)] text-text-tertiary">{h.by} · {formatTimestamp(h.at)}</span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

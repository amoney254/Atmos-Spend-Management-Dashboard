"use client";

import Link from "next/link";
import { Repeat } from "lucide-react";
import type { CardFrequency, RecurringItem } from "@/lib/types";
import { Pill } from "@/components/primitives/pill";
import { Tooltip } from "@/components/primitives/tooltip";
import { CHART_OF_ACCOUNTS } from "@/lib/seed/chart-of-accounts";
import { propertyName } from "@/lib/data/properties";
import { FREQUENCY_LABEL } from "@/lib/logic/recurring";
import { formatDate, money } from "@/lib/format";

export const recurringHref = (id: string) => `/expenses/recurring?item=${encodeURIComponent(id)}`;

export function glLabel(code: string): string {
  const gl = CHART_OF_ACCOUNTS.find((g) => g.code === code);
  return gl ? `${gl.code} · ${gl.name}` : code;
}

export const shortProperty = (code: string) => (code === "GROUP" ? "Group" : propertyName(code).replace("Hotelify ", ""));

export function sourceLabel(i: RecurringItem): string {
  if (i.source === "stipend") return `Stipend · ${i.employeeIds?.length ?? 0} people`;
  if (i.source === "virtual-card") return `Virtual card •••• ${i.cardLast4}`;
  return `Physical card •••• ${i.cardLast4} · ${i.cardholderName}`;
}

export function propertyLabel(i: RecurringItem): string {
  return i.allocation ? i.allocation.label : shortProperty(i.propertyCode ?? "GROUP");
}

export function allocationText(i: RecurringItem): string {
  return (i.allocation?.splits ?? []).map((s) => `${shortProperty(s.propertyCode)} ${money(s.amount)}`).join("\n");
}

export function isUnconfirmed(i: RecurringItem): boolean {
  return i.detected && !i.confirmedBy;
}

export function RecurringFlags({ item }: { item: RecurringItem }) {
  return (
    <span className="flex flex-wrap gap-1">
      {item.priceChange && <Pill tone="warning">Price changed</Pill>}
      {item.missedCharge && <Pill tone="warning">Missed charge</Pill>}
      {isUnconfirmed(item) && <Pill>Detected</Pill>}
      {item.status === "paused" && <Pill>Paused</Pill>}
      {item.status === "ended" && <Pill>Ended</Pill>}
    </span>
  );
}

/** The 12px Repeat mark used next to merchants that belong to a recurring item. */
export function RecurringMark({ item }: { item: RecurringItem }) {
  return (
    <Tooltip label={`Recurring · ${FREQUENCY_LABEL[item.frequency].toLowerCase()} · ${money(item.typicalAmount)}${item.amountType === "variable" ? " typical" : ""}. Last charge ${formatDate(item.lastCharge.date)}.`} action={{ label: "Open in Expenses › Recurring", href: recurringHref(item.id) }}>
      <Repeat size="0.75rem" className="shrink-0 text-text-tertiary" aria-label={`Recurring: ${item.name}`} data-testid="recurring-mark" />
    </Tooltip>
  );
}

const CARD_FREQUENCY_TEXT: Record<CardFrequency, string> = { monthly: "monthly", annual: "annual", "usage-based": "usage-based", "one-time": "one-time" };

/** "Recurring · monthly", linking to the card's item in Expenses › Recurring. */
export function RecurringLink({ item, frequency }: { item: RecurringItem; frequency: CardFrequency }) {
  return (
    <Link href={recurringHref(item.id)} onClick={(e) => e.stopPropagation()} className="inline-flex items-center gap-1 whitespace-nowrap text-text-primary underline decoration-border-strong underline-offset-2 hover:decoration-text-primary" data-testid="recurring-link">
      <Repeat size="0.75rem" className="text-text-tertiary" aria-hidden />
      Recurring · {CARD_FREQUENCY_TEXT[frequency]}
    </Link>
  );
}

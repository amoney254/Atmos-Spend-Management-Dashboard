"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, CreditCard, FilePen, FileText, Store } from "lucide-react";
import { cn } from "@/lib/utils";
import { Card, CardTitle } from "@/components/primitives/card";
import { Avatar } from "@/components/primitives/avatar";
import { Drawer } from "@/components/primitives/drawer";
import { AtmospherePhoto } from "@/components/primitives/empty-state";
import { AgentStatusLine } from "@/components/agents/agent-timeline";
import { usePropertyScope } from "@/components/shared/property-scope-pill";
import { useElementRem } from "@/hooks/use-element-rem";
import { splitRows } from "@/lib/logic/fitted-rows";
import { receiptAgentStats } from "@/lib/data/agents";
import type { WaitingItem } from "@/lib/data/overview";
import { money, plural } from "@/lib/format";
import { TODAY } from "@/lib/seed/now";
import { useFollowUps } from "@/lib/stores/agents-store";

const WAITING_ICON: Record<WaitingItem["key"], typeof FileText> = { bills: FileText, vendors: Store, card: CreditCard, drafts: FilePen, failed: AlertTriangle };

// Fixed row heights (rem) so the fit arithmetic is exact at every scale.
const NEEDS_ROW = 3.5;
const ATMOS_ROW = 2.75;
const ATMOS_HEADER = 4.25; // divider, title row and summary line
const VIEW_ALL = 1.75;

function unitFor(i: WaitingItem) {
  return i.key === "vendors" ? "vendor" : i.key === "card" ? "transaction" : i.key === "failed" ? "payment" : "invoice";
}

function NeedsRow({ i }: { i: WaitingItem }) {
  const Icon = WAITING_ICON[i.key];
  const red = i.key === "failed" && i.count > 0;
  return (
    <li style={{ height: `${NEEDS_ROW}rem` }} className="flex">
      <Link href={i.href} className="group flex min-w-0 flex-1 items-center gap-3 rounded-[0.875rem] px-2 transition-colors duration-[120ms] hover:bg-bg">
        <Avatar name={i.title} icon={Icon} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[0.875rem] font-medium text-text-primary">{i.title}</span>
          <span className="block truncate text-[max(11px,0.75rem)] tabular-nums text-text-tertiary">
            {i.amount !== null && i.count > 0 ? `${money(i.amount)} · ` : ""}
            {i.count === 0 ? "None" : plural(i.count, unitFor(i))}
          </span>
        </span>
        <span className={cn("flex h-[1.375rem] min-w-[1.75rem] items-center justify-center rounded-full px-2 text-[max(11px,0.75rem)] font-medium tabular-nums", i.count === 0 ? "bg-surface-2 text-text-tertiary" : red ? "bg-negative-tint text-negative" : "bg-accent-tint text-accent-ink")}>{i.count}</span>
      </Link>
    </li>
  );
}

/**
 * Needs you, then ΛTMOS is on it, in one card of fixed height. Each list shows
 * as many fixed-height rows as fit (measured with a ResizeObserver) and then
 * "View all"; the card never grows past its row.
 */
export function NeedsYouCard({ items, loading, className }: { items: WaitingItem[]; loading: boolean; className?: string }) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const available = useElementRem(bodyRef);
  const [allOpen, setAllOpen] = useState(false);
  const followUps = useFollowUps();
  const { scope } = usePropertyScope();
  const scoped = followUps.filter((f) => !scope || f.subject.propertyCode === scope);
  const waiting = scoped.filter((f) => f.status === "waiting").sort((a, b) => (b.events.at(-1)?.at ?? "").localeCompare(a.events.at(-1)?.at ?? ""));
  const stats = receiptAgentStats(scoped, TODAY.slice(0, 7));
  const total = items.reduce((s, i) => s + i.count, 0);
  // Before the first measurement (and in tests), show everything.
  const fit = available === null ? { primary: items.length, secondary: Math.min(3, waiting.length) } : splitRows({ availableRem: available, primary: { total: items.length, rowRem: NEEDS_ROW }, secondary: { total: waiting.length, rowRem: ATMOS_ROW, headerRem: ATMOS_HEADER }, viewAllRem: VIEW_ALL });
  const hiddenNeeds = items.length - fit.primary;

  return (
    <Card className={cn("flex min-h-0 flex-col", className)} data-testid="needs-you">
      <div className="flex items-center justify-between gap-3">
        <CardTitle>Needs you</CardTitle>
        {total > 0 ? <span className="rounded-full bg-accent-tint px-2.5 py-0.5 text-[max(11px,0.75rem)] font-medium tabular-nums text-accent-ink">{total}</span> : null}
      </div>
      <div ref={bodyRef} className="mt-3 flex min-h-0 flex-1 flex-col overflow-hidden" data-fit-body="">
        {loading ? null : total === 0 ? (
          <div className="flex flex-1 items-center gap-5">
            <AtmospherePhoto className="h-[9.375rem] w-[7.5rem] shrink-0" />
            <p className="text-[0.9375rem] text-text-primary">Nothing is waiting on you</p>
          </div>
        ) : (
          <>
            <ul className="flex flex-col" aria-label="Needs you">
              {items.slice(0, fit.primary).map((i) => (
                <NeedsRow key={i.key} i={i} />
              ))}
            </ul>
            {hiddenNeeds > 0 && (
              <button type="button" onClick={() => setAllOpen(true)} className="flex shrink-0 items-center text-left text-[0.8125rem] font-medium text-text-primary hover:underline" style={{ height: `${VIEW_ALL}rem` }}>
                View all {total}
              </button>
            )}
          </>
        )}
        <section aria-label="ΛTMOS is on it" className="mt-auto shrink-0 border-t border-border pt-3">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-[0.875rem] font-semibold text-text-primary">ΛTMOS is on it</h3>
          </div>
          <p className="mt-0.5 truncate text-[max(11px,0.75rem)] tabular-nums text-text-tertiary">
            {plural(waiting.length, "receipt")} being collected · {stats.collected} collected this month
          </p>
          <ul className="mt-1 flex flex-col">
            {waiting.slice(0, fit.secondary).map((f) => (
              <li key={f.subject.id} style={{ height: `${ATMOS_ROW}rem` }} className="flex">
                <Link href={f.subject.kind === "txn" ? `/card/transactions?tab=missing&txn=${f.subject.id}` : `/expenses/${f.subject.id}`} className="flex min-w-0 flex-1 items-center justify-between gap-3 rounded-[0.75rem] px-2 hover:bg-bg">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[0.8125rem] text-text-primary">
                      {f.subject.personName} · {f.subject.merchant}
                    </span>
                    <AgentStatusLine followUp={f} />
                  </span>
                  <span className="shrink-0 text-[max(11px,0.75rem)] tabular-nums text-text-tertiary">{money(f.subject.amount)}</span>
                </Link>
              </li>
            ))}
          </ul>
          <Link href="/agents" className="flex items-center text-[0.8125rem] font-medium text-text-primary hover:underline" style={{ height: `${VIEW_ALL}rem` }}>
            View all
          </Link>
        </section>
      </div>
      <Drawer open={allOpen} onClose={() => setAllOpen(false)} title="Needs you" subtitle={plural(total, "item")}>
        <ul className="flex flex-col">
          {items.map((i) => (
            <NeedsRow key={i.key} i={i} />
          ))}
        </ul>
      </Drawer>
    </Card>
  );
}

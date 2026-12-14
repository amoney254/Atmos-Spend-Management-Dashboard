"use client";

import { LAUNCH_FEATURES } from "@/lib/launch-scope";

import { useRef, useState } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { Card, CardTitle } from "@/components/primitives/card";
import { Drawer } from "@/components/primitives/drawer";
import { AtmospherePhoto } from "@/components/primitives/empty-state";
import { AgentStatusLine } from "@/components/agents/agent-timeline";
import { usePropertyScope } from "@/components/shared/property-scope-pill";
import { useElementRem } from "@/hooks/use-element-rem";
import { fittedRows, splitRows } from "@/lib/logic/fitted-rows";
import { receiptAgentStats } from "@/lib/data/agents";
import type { WaitingItem } from "@/lib/data/overview";
import { useIsWide } from "./coming-up";
import { formatCurrency, plural } from "@/lib/format";

/** Short money for the summary page ("$321.7k"). */
const compact = (v: number) => formatCurrency(v, { compact: true }).replace(/K$/, "k");
import { TODAY } from "@/lib/seed/now";
import { useFollowUps } from "@/lib/stores/agents-store";


// Fixed row heights (rem) so the fit arithmetic is exact at every scale.
const NEEDS_ROW = 3;
const ATMOS_ROW = 2.75;
const ATMOS_HEADER = 4.25; // divider, title row and summary line
const VIEW_ALL = 1.75;

function unitFor(i: WaitingItem) {
  return i.key === "vendors" ? "vendor" : i.key === "card" ? "transaction" : i.key === "failed" ? "payment" : "invoice";
}

function NeedsRow({ i }: { i: WaitingItem }) {
  if (i.dueToday) {
    return (
      <li style={{ height: `${NEEDS_ROW}rem` }} className="flex">
        <Link href={i.href} className="group flex min-w-0 flex-1 items-center gap-3 rounded-[0.875rem] px-2 transition-colors duration-[120ms] hover:bg-bg">
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[0.8125rem] font-normal text-text-primary">{i.title}</span>
            <span className="block truncate text-[max(11px,0.75rem)] tabular-nums text-text-tertiary">
              {i.amount !== null ? `${compact(i.amount)} · ` : ""}Due today
            </span>
          </span>
          <span className="shrink-0 text-right text-[0.8125rem] font-semibold text-accent-ink">Today</span>
        </Link>
      </li>
    );
  }
  const red = (i.key === "failed" || i.key === "overdue") && i.count > 0;
  return (
    <li style={{ height: `${NEEDS_ROW}rem` }} className="flex">
      <Link href={i.href} className="group flex min-w-0 flex-1 items-center gap-3 rounded-[0.875rem] px-2 transition-colors duration-[120ms] hover:bg-bg">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[0.8125rem] font-normal text-text-primary">{i.title}</span>
          <span className="block truncate text-[max(11px,0.75rem)] tabular-nums text-text-tertiary">
            {i.amount !== null && i.count > 0 ? `${compact(i.amount)} · ` : ""}
            {i.count === 0 ? "None" : plural(i.count, unitFor(i))}
          </span>
        </span>
        <span className={cn("min-w-[1.75rem] text-right text-[0.8125rem] tabular-nums", i.count === 0 ? "text-text-tertiary" : red ? "font-semibold text-negative" : "font-semibold text-accent-ink")}>{i.count}</span>
      </Link>
    </li>
  );
}

/**
 * Attention needed, then receipts being collected, in one card of fixed height. Each list shows
 * as many fixed-height rows as fit (measured with a ResizeObserver) and then
 * "View all"; the card never grows past its row.
 */
export function NeedsYouCard({ items, loading, className, display = "list" }: { items: WaitingItem[]; loading: boolean; className?: string; display?: string }) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const available = useElementRem(bodyRef);
  const [allOpen, setAllOpen] = useState(false);
  const followUps = useFollowUps();
  const { scope } = usePropertyScope();
  const scoped = followUps.filter((f) => !scope || f.subject.propertyCode === scope);
  const waiting = (LAUNCH_FEATURES.agents ? scoped : []).filter((f) => f.status === "waiting").sort((a, b) => (b.events.at(-1)?.at ?? "").localeCompare(a.events.at(-1)?.at ?? ""));
  const stats = receiptAgentStats(scoped, TODAY.slice(0, 7));
  const total = items.reduce((s, i) => s + i.count, 0);
  // Before the first measurement (and in tests), show everything.
  // With the receipts section switched off for launch, the list gets the whole box.
  const wide = useIsWide();
  const fit = available === null || !wide ? { primary: items.length, secondary: Math.min(3, waiting.length) } : !LAUNCH_FEATURES.agents ? { primary: fittedRows(available, NEEDS_ROW, items.length, VIEW_ALL), secondary: 0 } : splitRows({ availableRem: available, primary: { total: items.length, rowRem: NEEDS_ROW }, secondary: { total: Math.min(3, waiting.length), rowRem: ATMOS_ROW, headerRem: ATMOS_HEADER }, viewAllRem: VIEW_ALL });
  const hiddenNeeds = items.length - fit.primary;

  if (display === "count") {
    const open = items.filter((i) => i.count > 0);
    return (
      <Card className={cn("flex min-h-0 flex-col overflow-hidden", className)} data-testid="needs-you">
        <CardTitle>Attention needed</CardTitle>
        {loading ? null : total === 0 ? (
          <p className="mt-3 text-[0.8125rem] text-text-tertiary">Nothing is waiting on you.</p>
        ) : (
          <>
            <p className="mt-auto text-[2.5rem] font-semibold leading-none tabular-nums tracking-[-0.02em] text-accent-ink">{total}</p>
            <p className="mt-1 text-[0.8125rem] text-text-secondary">{plural(total, "item")} waiting on you</p>
            <p className="mt-2 line-clamp-2 text-[max(11px,0.75rem)] leading-relaxed text-text-tertiary">
              {open.map((i, n) => (
                <span key={i.key}>
                  {n > 0 && " · "}
                  <Link href={i.href} className="hover:text-text-primary hover:underline">
                    {i.dueToday ? i.title : `${i.count} ${i.title.toLowerCase()}`}
                  </Link>
                </span>
              ))}
            </p>
          </>
        )}
      </Card>
    );
  }

  return (
    <Card className={cn("flex min-h-0 flex-col", className)} data-testid="needs-you">
      <div className="flex items-center justify-between gap-3">
        <CardTitle>Attention needed</CardTitle>
        {total > 0 ? <span className="text-[0.8125rem] font-semibold tabular-nums text-accent-ink">{total}</span> : null}
      </div>
      <div ref={bodyRef} className="mt-3 flex flex-col lg:min-h-0 lg:flex-1 lg:overflow-hidden" data-fit-body="">
        {loading ? null : total === 0 ? (
          <div className="flex flex-1 items-center gap-5">
            <AtmospherePhoto className="h-[9.375rem] w-[7.5rem] shrink-0" />
            <p className="text-[1.0625rem] text-text-primary font-semibold">Nothing is waiting on you</p>
          </div>
        ) : (
          <>
            <ul className="flex flex-col" aria-label="Attention needed">
              {items.slice(0, fit.primary).map((i) => (
                <NeedsRow key={i.key} i={i} />
              ))}
            </ul>
            {hiddenNeeds > 0 && (
              <button type="button" onClick={() => setAllOpen(true)} className="flex shrink-0 items-center text-left text-[0.8125rem] font-normal text-text-primary hover:underline" style={{ height: `${VIEW_ALL}rem` }}>
                View all {total}
              </button>
            )}
          </>
        )}
        {LAUNCH_FEATURES.agents && <section aria-label="Receipts being collected" className="mt-auto shrink-0 border-t border-border pt-3">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-[0.8125rem] font-semibold text-text-primary">Receipts being collected</h3>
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
                  <span className="shrink-0 text-[max(11px,0.75rem)] tabular-nums text-text-tertiary">{compact(f.subject.amount)}</span>
                </Link>
              </li>
            ))}
          </ul>
          <Link href="/agents" className="flex items-center text-[0.8125rem] font-normal text-text-primary hover:underline" style={{ height: `${VIEW_ALL}rem` }}>
            View all
          </Link>
        </section>}
      </div>
      <Drawer open={allOpen} onClose={() => setAllOpen(false)} title="Attention needed" subtitle={plural(total, "item")}>
        <ul className="flex flex-col">
          {items.map((i) => (
            <NeedsRow key={i.key} i={i} />
          ))}
        </ul>
      </Drawer>
    </Card>
  );
}

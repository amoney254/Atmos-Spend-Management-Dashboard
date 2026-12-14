"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { Card, CardTitle } from "@/components/primitives/card";
import { Drawer } from "@/components/primitives/drawer";
import { useElementRem } from "@/hooks/use-element-rem";
import { fittedRows } from "@/lib/logic/fitted-rows";
import { addDays, diffDays } from "@/lib/dates";
import { Figure } from "@/components/primitives/figure";
import { TODAY } from "@/lib/seed/now";
import type { ComingItem } from "@/lib/data/overview";
import { formatCurrency, formatDate, formatWeekday, plural } from "@/lib/format";

/** Short money, as the rest of the Overview draws it ("$4.2k"). */
const compact = (v: number) => formatCurrency(v, { compact: true }).replace(/K$/, "k");

// Same fixed row height as Attention needed, so the two boxes line up.
const ROW = 3;
const VIEW_ALL = 1.75;

const WIDE = "(min-width: 1024px)";

/**
 * True on wide screens, where Overview boxes have fixed heights and lists fit rows to the box.
 * On narrow screens boxes grow with their content, so lists show every row.
 */
export function useIsWide(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mq = window.matchMedia(WIDE);
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    },
    () => window.matchMedia(WIDE).matches,
    () => true
  );
}

/** "Tomorrow", "In 3 days". */
function whenLabel(date: string) {
  const days = diffDays(TODAY, date);
  return days === 1 ? "Tomorrow" : `In ${days} days`;
}

function ComingRow({ i }: { i: ComingItem }) {
  return (
    <li style={{ height: `${ROW}rem` }} className="flex">
      <Link href={i.href} className="group flex min-w-0 flex-1 items-center gap-3 rounded-[0.875rem] px-2 transition-colors duration-[120ms] hover:bg-bg">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[0.8125rem] font-normal text-text-primary">{i.title}</span>
          <span className="block truncate text-[max(11px,0.75rem)] tabular-nums text-text-tertiary">
            {i.amount !== null ? `${compact(i.amount)} · ` : ""}
            {formatWeekday(i.date)}, {formatDate(i.date)}
          </span>
        </span>
        <span className="shrink-0 text-right text-[0.8125rem] tabular-nums text-text-secondary">{whenLabel(i.date)}</span>
      </Link>
    </li>
  );
}

/**
 * What is coming up in the next two weeks, soonest first. Shows as many rows as fit
 * in the box, then "View all". Items due today move to Attention needed instead.
 */
export function ComingUpCard({ items, loading, className, display = "list" }: { items: ComingItem[]; loading: boolean; className?: string; display?: string }) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const available = useElementRem(bodyRef);
  const [allOpen, setAllOpen] = useState(false);
  const wide = useIsWide();
  const shown = available === null || !wide ? items.length : fittedRows(available, ROW, items.length, VIEW_ALL);

  if (display === "days" || display === "next") {
    return (
      <Card className={cn("flex min-h-0 flex-col overflow-hidden", className)} data-testid="coming-up">
        <div className="flex items-center justify-between gap-3">
          <CardTitle>Coming up</CardTitle>
          <span className="text-[0.8125rem] tabular-nums text-text-tertiary">{display === "days" ? "Next 7 days" : "Next 14 days"}</span>
        </div>
        {loading ? null : display === "next" ? <NextUp items={items} /> : <ByDay items={items} />}
      </Card>
    );
  }

  return (
    <Card className={cn("flex min-h-0 flex-col", className)} data-testid="coming-up">
      <div className="flex items-center justify-between gap-3">
        <CardTitle>Coming up</CardTitle>
        {items.length > 0 ? <span className="text-[0.8125rem] tabular-nums text-text-tertiary">Next 14 days</span> : null}
      </div>
      <div ref={bodyRef} className="mt-3 flex flex-col lg:min-h-0 lg:flex-1 lg:overflow-hidden">
        {loading ? null : items.length === 0 ? (
          <p className="text-[0.8125rem] text-text-tertiary">Nothing due in the next 14 days.</p>
        ) : (
          <>
            <ul className="flex flex-col" aria-label="Coming up">
              {items.slice(0, shown).map((i) => (
                <ComingRow key={i.id} i={i} />
              ))}
            </ul>
            {shown < items.length && (
              <button type="button" onClick={() => setAllOpen(true)} className="flex shrink-0 items-center text-left text-[0.8125rem] font-normal text-text-primary hover:underline" style={{ height: `${VIEW_ALL}rem` }}>
                View all {items.length}
              </button>
            )}
          </>
        )}
      </div>
      <Drawer open={allOpen} onClose={() => setAllOpen(false)} title="Coming up" subtitle={`${plural(items.length, "item")} in the next 14 days`}>
        <ul className="flex flex-col">
          {items.map((i) => (
            <ComingRow key={i.id} i={i} />
          ))}
        </ul>
      </Drawer>
    </Card>
  );
}

/** The next 7 days, one row per day: how many things and how much. */
function ByDay({ items }: { items: ComingItem[] }) {
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(TODAY, i + 1);
    const list = items.filter((x) => x.date === date);
    return { date, count: list.length, amount: list.reduce((t, x) => t + (x.amount ?? 0), 0) };
  });
  return (
    <ul className="mt-3 flex flex-col" aria-label="Coming up by day">
      {days.map((d) => (
        <li key={d.date} className="flex items-center justify-between gap-3 border-t border-border py-1.5 text-[0.8125rem] tabular-nums first:border-t-0">
          <span className="text-text-primary">
            {formatWeekday(d.date)}, {formatDate(d.date)}
          </span>
          <span className={d.count ? "text-text-secondary" : "text-text-tertiary"}>{d.count ? `${plural(d.count, "item")} · ${compact(d.amount)}` : "Nothing"}</span>
        </li>
      ))}
    </ul>
  );
}

/** Only the next item, large, then a count of what follows this week. */
function NextUp({ items }: { items: ComingItem[] }) {
  const next = items[0];
  if (!next) return <p className="mt-3 text-[0.8125rem] text-text-tertiary">Nothing due in the next 14 days.</p>;
  const thisWeek = items.slice(1).filter((x) => diffDays(TODAY, x.date) <= 7).length;
  return (
    <Link href={next.href} className="mt-3 flex min-h-0 flex-1 flex-col rounded-[0.875rem] hover:opacity-80">
      <span className="text-[0.8125rem] text-text-secondary">{whenLabel(next.date)} · {formatWeekday(next.date)}, {formatDate(next.date)}</span>
      <span className="mt-1 text-[1.0625rem] font-semibold leading-snug text-text-primary">{next.title}</span>
      {next.amount !== null && <Figure value={compact(next.amount)} size="tile" className="mt-auto" />}
      <span className="mt-2 text-[max(11px,0.75rem)] text-text-tertiary">{thisWeek ? `Then ${plural(thisWeek, "more item")} in the next 7 days` : "Nothing else in the next 7 days"}</span>
    </Link>
  );
}

"use client";

import { useMemo } from "react";
import { Filter } from "lucide-react";
import { cn } from "@/lib/utils";
import { Select } from "@/components/primitives/input";
import { Button } from "@/components/primitives/button";
import { EmptyState } from "@/components/primitives/empty-state";
import { useQueryParams } from "@/hooks/use-query-state";
import { CARD_CATEGORIES } from "@/lib/data/card";
import { USALI_CHIPS, USALI_CHIP_LABEL, deptParam, filterCardSpend, hasCardFilters, parseCardSpendFilters, toggleDept, type CardSpendFilters } from "@/lib/data/card-filters";
import { useTeams } from "@/lib/stores/teams-store";
import { useCards } from "@/lib/stores/card-store";
import { DEPARTMENT_LABEL } from "@/lib/config/usali";
import type { CardTransaction } from "@/lib/types";

export type FilterChipSpec = { k: string; label: string; clear: () => void };

/** The card spend filters in the URL, a predicate over transactions and removable chips. */
export function useCardSpendFilters() {
  const { get, set } = useQueryParams();
  const teams = useTeams();
  const cards = useCards();
  const filters = parseCardSpendFilters(get);
  const holders = useMemo(() => [...new Map(cards.map((c) => [c.cardholderId, c.cardholderName])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [cards]);
  const update = (patch: Partial<Record<"dept" | "category" | "team" | "holder", string | null>>) => set({ ...patch, page: null });
  const apply = <T extends Pick<CardTransaction, "department" | "category" | "cardholderId">>(txns: T[]) => filterCardSpend(txns, filters, teams.membership);
  const chips: FilterChipSpec[] = [
    ...filters.depts.map((d) => ({ k: `d-${d}`, label: `USALI: ${USALI_CHIP_LABEL[d]}`, clear: () => update({ dept: deptParam(filters.depts.filter((x) => x !== d)) }) })),
    ...(filters.category ? [{ k: "cat", label: `Category: ${filters.category}`, clear: () => update({ category: null }) }] : []),
    ...(filters.team ? [{ k: "team", label: `Department: ${teams.teams.find((t) => t.id === filters.team)?.name ?? filters.team}`, clear: () => update({ team: null }) }] : []),
    ...(filters.holder ? [{ k: "holder", label: `Cardholder: ${holders.find(([id]) => id === filters.holder)?.[1] ?? filters.holder}`, clear: () => update({ holder: null }) }] : []),
  ];
  const clear = () => update({ dept: null, category: null, team: null, holder: null });
  return { filters, apply, chips, clear, update, holders, teams: teams.teams, active: hasCardFilters(filters), membership: teams.membership };
}

/** All · F&B · Rooms · … chips with department dots. Multi-select; All clears them. */
export function UsaliChips({ filters, onChange, className }: { filters: CardSpendFilters; onChange: (dept: string | null) => void; className?: string }) {
  const none = filters.depts.length === 0;
  const chip = "inline-flex h-8 items-center gap-2 rounded-full px-3.5 text-[0.8125rem] font-normal transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30";
  return (
    <div role="group" aria-label="USALI department" className={cn("flex flex-wrap items-center gap-1.5", className)}>
      <button type="button" aria-pressed={none} onClick={() => onChange(null)} className={cn(chip, none ? "bg-text-primary text-white" : "bg-surface-1 text-text-secondary shadow-[0_0_0_1px_var(--color-border)] hover:text-text-primary")}>
        All
      </button>
      {USALI_CHIPS.map((d) => {
        const on = filters.depts.includes(d);
        return (
          <button
            key={d}
            type="button"
            aria-pressed={on}
            title={DEPARTMENT_LABEL[d]}
            onClick={() => onChange(deptParam(toggleDept(filters.depts, d)))}
            className={cn(chip, on ? "bg-text-primary text-white" : "bg-surface-1 text-text-secondary shadow-[0_0_0_1px_var(--color-border)] hover:text-text-primary")}
          >
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: `var(--dept-${d})` }} aria-hidden />
            {USALI_CHIP_LABEL[d]}
          </button>
        );
      })}
    </div>
  );
}

/** Category, Department (team) and Cardholder dropdowns. */
export function CardSpendSelects({ f }: { f: ReturnType<typeof useCardSpendFilters> }) {
  return (
    <>
      <Select aria-label="Category" value={f.filters.category} onChange={(e) => f.update({ category: e.target.value || null })}>
        <option value="">All categories</option>
        {CARD_CATEGORIES.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </Select>
      <Select aria-label="Department" value={f.filters.team} onChange={(e) => f.update({ team: e.target.value || null })}>
        <option value="">All departments</option>
        {f.teams.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </Select>
      <Select aria-label="Cardholder" value={f.filters.holder} onChange={(e) => f.update({ holder: e.target.value || null })}>
        <option value="">All cardholders</option>
        {f.holders.map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </Select>
    </>
  );
}

/** Nothing matches: the olive-light empty state with a way back. */
export function NoMatchingSpend({ onClear, bare = false }: { onClear: () => void; bare?: boolean }) {
  return (
    <EmptyState
      icon={Filter}
      bare={bare}
      title="No card spend matches these filters"
      description="Try fewer departments or another cardholder."
      action={
        <Button size="sm" onClick={onClear}>
          Clear filters
        </Button>
      }
    />
  );
}

"use client";

import { Users } from "lucide-react";
import { CardFace } from "./card-face";
import { Avatar } from "@/components/primitives/avatar";
import { UsageBar } from "@/components/primitives/usage-bar";
import { EmptyState } from "@/components/primitives/empty-state";
import { money } from "@/lib/format";
import type { GroupSummary } from "@/lib/data/teams";

const MAX_AVATARS = 5;

/**
 * A department or property as one card: the face colored by what its cards
 * spent this cycle, then the people, the card count, the spend and a bar
 * against the cards' combined monthly limits. Click to see its people.
 */
export function CardGroupGrid({ groups, kind, onOpen }: { groups: GroupSummary[]; kind: "department" | "property"; onOpen: (id: string) => void }) {
  const shown = groups.filter((g) => g.cards.length > 0);
  if (shown.length === 0) return <EmptyState icon={Users} title="No cards here yet" description="Cards issued to these people show up here." />;
  return (
    <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-label={kind === "department" ? "Departments" : "Properties"}>
      {shown.map((g) => (
        <li key={g.id}>
          <button
            type="button"
            onClick={() => onOpen(g.id)}
            className="group flex w-full flex-col gap-4 rounded-[var(--radius-card)] bg-surface-1 p-4 text-left shadow-card transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-[0_0.625rem_1.875rem_-1.125rem_rgba(0,0,0,0.35)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30"
            aria-label={`${g.name}: ${g.cards.length} cards, ${money(g.spend)} this cycle. Show its people.`}
          >
            <CardFace cardId={`group-${g.id}`} spend={g.byDept} name={g.name} last4="" caption={`${g.cards.length} ${g.cards.length === 1 ? "card" : "cards"}`} size="md" />
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-[0.875rem] font-medium text-text-primary">{g.name}</p>
                <p className="text-[max(11px,0.75rem)] text-text-tertiary">
                  {g.cards.length} {g.cards.length === 1 ? "card" : "cards"} · {g.people.length} {g.people.length === 1 ? "person" : "people"}
                </p>
              </div>
              <span className="flex -space-x-1" aria-hidden>
                {g.people.slice(0, MAX_AVATARS).map((p) => (
                  <Avatar key={p.id} name={p.name} size="sm" className="ring-2 ring-surface-1" />
                ))}
                {g.people.length > MAX_AVATARS && <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-segment-track px-1.5 text-[max(11px,0.6875rem)] tabular-nums text-text-secondary ring-2 ring-surface-1">+{g.people.length - MAX_AVATARS}</span>}
              </span>
            </div>
            <div>
              <div className="mb-1.5 flex items-baseline justify-between text-[max(11px,0.75rem)]">
                <span className="text-text-secondary">Spend this cycle</span>
                <span className="tabular-nums text-text-primary">{money(g.spend)}</span>
              </div>
              <UsageBar used={g.spend} limit={g.limit} size="sm" showLabel ariaLabel={`${g.name} spend against combined monthly limits`} />
            </div>
          </button>
        </li>
      ))}
    </ul>
  );
}

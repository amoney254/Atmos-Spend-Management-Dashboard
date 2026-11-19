import Link from "next/link";
import { Building2 } from "lucide-react";
import { connectionHref } from "@/components/settings/connections-panel";
import { Card } from "@/components/primitives/card";
import { cn } from "@/lib/utils";
import { formatAgo, formatNumber } from "@/lib/format";
import { groupLine, type PmsContext } from "@/lib/data/pms-context";

/** "From the PMS" card: a two-column grid of facts plus groups on the books. No narrative. */
export function PmsFactsCard({ context, title = "From the PMS", bare = false }: { context: PmsContext; title?: string; bare?: boolean }) {
  const body = (
    <>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h2 className="text-[17px] font-semibold tracking-[-0.01em] text-text-primary">{title}</h2>
        <span className="text-[12px] text-text-tertiary">
          <Link href={connectionHref(context.source)} className="underline-offset-2 hover:text-text-secondary hover:underline">
            {context.source}
          </Link>{" "}
          · synced {formatAgo(context.syncedAt)}
        </span>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-4">
        {context.facts.map((f) => (
          <div key={f.label} className="min-w-0">
            <dt className="text-[12px] text-text-tertiary">{f.label}</dt>
            <dd className={cn("mt-0.5 text-[18px] font-medium tabular-nums leading-tight", f.tone === "negative" ? "text-negative" : "text-text-primary")}>{f.value}</dd>
            {f.sublabel && <dd className="mt-0.5 text-[12px] text-text-secondary">{f.sublabel}</dd>}
            <dd className="mt-0.5 text-[11px] text-text-tertiary">
              <Link href={connectionHref(f.source)} className="underline-offset-2 hover:text-text-secondary hover:underline">
                {f.source === "Micros" ? "Micros POS" : f.source}
              </Link>
            </dd>
          </div>
        ))}
      </dl>
      {context.groups.length > 0 && (
        <div className="mt-4 rounded-lg bg-surface-2 p-3">
          <p className="text-[12px] text-text-tertiary">Groups on the books</p>
          <ul className="mt-2 flex flex-col gap-2">
            {context.groups.map((g) => (
              <li key={`${g.name}-${g.arrival}`} className="flex flex-wrap items-baseline justify-between gap-2 text-[13px]">
                <span className="text-text-primary">{g.name}</span>
                <span className="tabular-nums text-text-secondary">
                  {groupLine(g)}
                  {g.banquetEvents > 0 && ` · ${g.banquetEvents} banquet ${g.banquetEvents === 1 ? "event" : "events"}, ${formatNumber(g.banquetCovers)} covers`}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
  if (bare) return <div>{body}</div>;
  return <Card className="p-5">{body}</Card>;
}

export function PmsHeadline({ text }: { text: string }) {
  if (!text) return <span className="text-[12px] text-text-tertiary">—</span>;
  return (
    <span className="inline-flex w-[200px] items-center gap-1.5 text-[12px] text-text-secondary">
      <Building2 size={12} strokeWidth={2} className="shrink-0 text-text-tertiary" />
      <span className="truncate">{text}</span>
    </span>
  );
}

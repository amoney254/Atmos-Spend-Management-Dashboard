"use client";

import { createContext, useContext } from "react";
import { Info } from "lucide-react";
import { Card, CardLabel } from "@/components/primitives/card";
import { Figure } from "@/components/primitives/figure";
import { Tooltip } from "@/components/primitives/tooltip";
import { cn } from "@/lib/utils";

/** True inside a <StatRow>: tiles render as cells of one summary strip, not as separate cards. */
const InStrip = createContext(false);

/**
 * One fact: label, figure, and a caption or DeltaLine. On its own it is a
 * white card; inside a StatRow it is a cell of the strip. `primary` marks the
 * one figure the page leads with (drawn larger); the others stay compact.
 */
export function StatTile({
  label,
  definition,
  value,
  delta,
  caption,
  className,
  children,
  primary = false,
}: {
  label: string;
  definition?: string;
  value: string;
  delta?: React.ReactNode;
  caption?: React.ReactNode;
  className?: string;
  children?: React.ReactNode;
  primary?: boolean;
}) {
  const strip = useContext(InStrip);
  const head = (
    <div className="flex items-center gap-1.5 pr-4">
      <CardLabel className={strip ? "text-[max(11px,0.75rem)]" : undefined}>{label}</CardLabel>
      {definition && (
        <Tooltip label={definition} title={label}>
          <Info size="0.75rem" className="shrink-0 text-text-tertiary" aria-label={`About ${label}`} />
        </Tooltip>
      )}
    </div>
  );

  if (strip) {
    return (
      <div className={cn("summary-cell relative flex min-w-0 flex-col gap-1.5 px-5 py-4", primary && "summary-cell-primary", className)} data-primary={primary ? "" : undefined}>
        {head}
        <Figure value={value} size="stat" className={primary ? "summary-figure-primary" : "summary-figure"} />
        {delta}
        {caption && <p className="truncate text-[max(11px,0.75rem)] text-text-tertiary">{caption}</p>}
        {children}
      </div>
    );
  }

  return (
    <Card className={`relative flex flex-col gap-3 overflow-hidden p-6 ${className ?? ""}`}>
      {head}
      <Figure value={value} size="stat" className="mt-1" />
      {delta}
      {caption && <p className="text-[max(11px,0.75rem)] text-text-tertiary">{caption}</p>}
      {children}
    </Card>
  );
}

/**
 * A summary strip: one white surface split by hairlines, instead of a row of
 * identical cards. Put the tile that needs action first and mark it `primary`.
 */
export function StatRow({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <Card className={cn("overflow-hidden p-0", className)} data-summary-strip="">
      <InStrip.Provider value={true}>
        <div className="summary-strip grid grid-cols-1 divide-y divide-border sm:grid-cols-2 sm:divide-y-0 lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none">{children}</div>
      </InStrip.Provider>
    </Card>
  );
}

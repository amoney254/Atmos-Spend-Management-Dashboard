import { Info } from "lucide-react";
import { Card, CardLabel } from "@/components/primitives/card";
import { Figure } from "@/components/primitives/figure";
import { Tooltip } from "@/components/primitives/tooltip";

/** One-fact tile: label, a stat-size figure, and a caption or DeltaLine. */
export function StatTile({
  label,
  definition,
  value,
  delta,
  caption,
  className,
  children,
}: {
  label: string;
  definition?: string;
  value: string;
  delta?: React.ReactNode;
  caption?: React.ReactNode;
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <Card className={`relative flex flex-col gap-3 overflow-hidden p-6 ${className ?? ""}`}>
      <div className="flex items-center gap-1.5 pr-4">
        <CardLabel>{label}</CardLabel>
        {definition && (
          <Tooltip label={definition} title={label}>
            <Info size="0.75rem" className="shrink-0 text-text-tertiary" aria-label={`About ${label}`} />
          </Tooltip>
        )}
      </div>
      <Figure value={value} size="stat" className="mt-1" />
      {delta}
      {caption && <p className="text-[max(11px,0.75rem)] text-text-tertiary">{caption}</p>}
      {children}
    </Card>
  );
}

export function StatRow({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-[repeat(auto-fit,minmax(13.75rem,1fr))] gap-4">{children}</div>;
}

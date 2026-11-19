import { Info } from "lucide-react";
import { Card, CardLabel } from "@/components/primitives/card";
import { KpiNumber } from "@/components/primitives/kpi-number";
import { Tooltip } from "@/components/primitives/tooltip";

/** One-fact KPI tile: label, value, and a caption or DeltaLine. */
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
    <Card className={`relative flex flex-col gap-2.5 overflow-hidden p-5 ${className ?? ""}`}>
      <div className="flex items-center gap-1.5 pr-4">
        <CardLabel>{label}</CardLabel>
        {definition && (
          <Tooltip label={definition} title={label}>
            <Info size={11} className="shrink-0 text-text-tertiary" aria-label={`About ${label}`} />
          </Tooltip>
        )}
      </div>
      <KpiNumber>{value}</KpiNumber>
      {delta}
      {caption && <p className="text-[12px] text-text-tertiary">{caption}</p>}
      {children}
    </Card>
  );
}

export function StatRow({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-[repeat(auto-fit,minmax(216px,1fr))] gap-4">{children}</div>;
}

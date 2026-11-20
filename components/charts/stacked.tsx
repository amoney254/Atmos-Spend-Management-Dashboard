"use client";

import { useState } from "react";
import { cn, rem } from "@/lib/utils";
import { ChartTooltip, INK, ORANGE, type CapsuleDatum } from "./grammar";

type Tooltip = NonNullable<CapsuleDatum["tooltip"]>;
type Band = { color: string; label: string };

export type StackedDatum = { key: string; label: string; segments: { value: number; color: string }[]; current?: boolean; currentLabel?: string; band?: Band; tooltip?: Tooltip };
export type PairedDatum = { key: string; label: string; values: { value: number; color: string }[]; current?: boolean; currentLabel?: string; band?: Band; tooltip?: Tooltip };

/** Shared column shell: band behind, pill above the current period, the label below, a hover tooltip. */
function Columns<T extends { key: string; label: string; current?: boolean; currentLabel?: string; band?: Band; tooltip?: Tooltip }>({ data, ariaLabel, height, className, children }: { data: T[]; ariaLabel: string; height: number; className?: string; children: (d: T) => React.ReactNode }) {
  const [hover, setHover] = useState<string | null>(null);
  const dense = data.length > 16;
  const labelEvery = Math.max(1, Math.ceil(data.length / 12));
  const hovered = data.find((d) => d.key === hover);
  return (
    <div className={cn("relative", className)}>
      <div role="img" aria-label={ariaLabel} className={cn("flex items-end justify-between", dense ? "gap-[0.1875rem]" : "gap-1.5")} onMouseLeave={() => setHover(null)}>
        {data.map((d, i) => {
          const dim = hover !== null && hover !== d.key;
          return (
            <div key={d.key} tabIndex={d.tooltip ? 0 : -1} onMouseEnter={() => setHover(d.key)} onFocus={() => setHover(d.key)} onBlur={() => setHover(null)} className="group relative flex min-w-0 flex-1 flex-col items-center gap-2 outline-none" data-state={d.current ? "current" : "past"} data-band={d.band?.label}>
              {d.band && (
                <span
                  aria-hidden
                  className={cn("pointer-events-none absolute -bottom-1 top-[2.125rem]", dense ? "-left-[0.0938rem] -right-[0.0938rem]" : "-left-[0.1875rem] -right-[0.1875rem]", data[i - 1]?.band?.label !== d.band.label && "rounded-l-[0.75rem]", data[i + 1]?.band?.label !== d.band.label && "rounded-r-[0.75rem]")}
                  style={{ backgroundColor: d.band.color }}
                />
              )}
              <div className={cn("relative flex h-[2.375rem] flex-col items-center justify-end transition-opacity duration-150", dim && "opacity-50")}>
                {d.current && <span className="whitespace-nowrap rounded-full bg-surface-2 px-2 py-[0.0625rem] text-[max(11px,0.6875rem)] font-medium text-text-secondary">{d.currentLabel}</span>}
              </div>
              <div className={cn("relative flex w-full justify-center transition-opacity duration-150", dim && "opacity-50")} style={{ height: rem(height) }}>
                {children(d)}
              </div>
              <span className={cn("relative whitespace-nowrap text-[max(11px,0.6875rem)] tabular-nums text-text-tertiary", dense && i % labelEvery !== 0 && i !== data.length - 1 && "invisible", data.length > 6 && i % 2 === 1 && !d.current && "max-sm:invisible", d.current && "font-medium text-text-primary")}>{d.label}</span>
            </div>
          );
        })}
      </div>
      {hovered?.tooltip && <ChartTooltip key={hovered.key} index={data.indexOf(hovered)} count={data.length} tooltip={hovered.tooltip} />}
      <ul className="sr-only">
        {data.map((d) => (
          <li key={d.key}>
            {d.label}: {d.tooltip?.amount}
            {d.tooltip?.facts ? ` (${d.tooltip.facts.join("; ")})` : ""}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Stacked capsule columns: a track capsule per period with the segments
 * stacked from the bottom (first segment lowest) and a 2px gap between them.
 * The current, partial period gets a dashed outline and a pill above it.
 */
export function StackedCapsules({ data, ariaLabel, height = 168, columnWidth = 28, className }: { data: StackedDatum[]; ariaLabel: string; height?: number; columnWidth?: number; className?: string }) {
  const top = Math.max(1, ...data.map((d) => d.segments.reduce((s, x) => s + x.value, 0)));
  return (
    <Columns data={data} ariaLabel={ariaLabel} height={height} className={className}>
      {(d) => (
        <div className={cn("relative flex h-full w-full flex-col-reverse gap-[0.125rem] overflow-hidden rounded-full p-0", d.band ? "bg-white/70" : "bg-track", d.current && "outline-dashed outline-1 -outline-offset-1 outline-text-tertiary")} style={{ maxWidth: rem(columnWidth) }}>
          {d.segments
            .filter((s) => s.value > 0)
            .map((s, i) => (
              <span key={i} className="capsule-fill block w-full shrink-0 rounded-full" style={{ height: `${(s.value / top) * 100}%`, backgroundColor: s.color, ["--y" as string]: "0%", ["--i" as string]: i }} />
            ))}
        </div>
      )}
    </Columns>
  );
}

/** Two thin capsules per period, side by side: one per vendor on screen. */
export function PairedCapsules({ data, ariaLabel, height = 168, className }: { data: PairedDatum[]; ariaLabel: string; height?: number; className?: string }) {
  const top = Math.max(1, ...data.flatMap((d) => d.values.map((v) => v.value)));
  return (
    <Columns data={data} ariaLabel={ariaLabel} height={height} className={className}>
      {(d) => (
        <div className="flex h-full items-end gap-[0.1875rem]">
          {d.values.map((v, i) => (
            <div key={i} className={cn("relative h-full overflow-hidden rounded-full", d.band ? "bg-white/70" : "bg-track", d.current && "outline-dashed outline-1 -outline-offset-1 outline-text-tertiary")} style={{ width: rem(10) }}>
              <span className="capsule-fill absolute inset-x-0 bottom-0 rounded-full" style={{ height: `${(v.value / top) * 100}%`, backgroundColor: v.color, ["--y" as string]: "0%", ["--i" as string]: i }} />
            </div>
          ))}
        </div>
      )}
    </Columns>
  );
}

export { INK, ORANGE };

"use client";

/** Legend in 12px text-secondary with 10px square swatches. */
export function ChartLegend({ items }: { items: { label: string; color: string; dashed?: boolean }[] }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px] text-text-secondary">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          {i.dashed ? (
            <span className="inline-block h-0 w-[10px] border-t-2 border-dashed" style={{ borderColor: i.color }} aria-hidden />
          ) : (
            <span className="inline-block h-[10px] w-[10px] rounded-[2px]" style={{ backgroundColor: i.color }} aria-hidden />
          )}
          {i.label}
        </li>
      ))}
    </ul>
  );
}

/** Tooltip box in the TrendSparkline style. */
export function ChartTooltipBox({ title, rows }: { title: string; rows: { label: string; value: string; color?: string; strong?: boolean }[] }) {
  return (
    <div className="rounded-lg border border-border bg-surface-elevated px-2.5 py-2 text-[11px] shadow-xl">
      <p className="mb-1 font-medium text-text-primary">{title}</p>
      {rows.map((r) => (
        <p key={r.label} className="flex items-center justify-between gap-4 text-text-secondary">
          <span className="flex items-center gap-1.5">
            {r.color && <span className="inline-block h-2 w-2 rounded-[2px]" style={{ backgroundColor: r.color }} />}
            {r.label}
          </span>
          <span className={r.strong ? "tabular-nums font-medium text-text-primary" : "tabular-nums text-text-primary"}>{r.value}</span>
        </p>
      ))}
    </div>
  );
}

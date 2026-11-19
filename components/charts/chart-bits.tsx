"use client";

/** Dot + label legend (12px, secondary), for the top-right of a card. */
export function ChartLegend({ items }: { items: { label: string; color: string; dashed?: boolean }[] }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px] text-text-secondary">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          {i.dashed ? (
            <span className="inline-block h-0 w-[10px] border-t-[1.5px] border-dashed" style={{ borderColor: i.color }} aria-hidden />
          ) : (
            <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ backgroundColor: i.color }} aria-hidden />
          )}
          {i.label}
        </li>
      ))}
    </ul>
  );
}

/** Chart tooltip: a white card, radius 14, with a soft shadow. */
export function ChartTooltipBox({ title, rows }: { title: string; rows: { label: string; value: string; color?: string; strong?: boolean }[] }) {
  return (
    <div className="min-w-[180px] rounded-[14px] bg-surface-elevated px-3.5 py-3 text-[12px] shadow-pop">
      <p className="mb-1.5 text-text-secondary">{title}</p>
      {rows.map((r) => (
        <p key={r.label} className="flex items-center justify-between gap-4 py-0.5 text-text-secondary">
          <span className="flex items-center gap-1.5">
            {r.color && <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ backgroundColor: r.color }} />}
            {r.label}
          </span>
          <span className={r.strong ? "font-medium tabular-nums text-text-primary" : "tabular-nums text-text-primary"}>{r.value}</span>
        </p>
      ))}
    </div>
  );
}

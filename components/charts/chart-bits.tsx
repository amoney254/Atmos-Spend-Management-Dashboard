"use client";

/** Dot + label legend (12px, secondary), for the top-right of a card. */
export function ChartLegend({ items }: { items: { label: string; color: string; dashed?: boolean }[] }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[max(11px,0.75rem)] text-text-secondary">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          {i.dashed ? (
            <span className="inline-block h-0 w-[0.625rem] border-t-[0.0938rem] border-dashed" style={{ borderColor: i.color }} aria-hidden />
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
    <div className="min-w-[11.25rem] rounded-[0.875rem] bg-surface-elevated px-3.5 py-3 text-[max(11px,0.75rem)] shadow-pop">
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

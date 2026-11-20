import { cn } from "@/lib/utils";

export type BarRowDatum = {
  id: string;
  label: string;
  sublabel?: string;
  /** Shown right after the label, e.g. a small icon. */
  labelExtra?: React.ReactNode;
  value: number | null;
  rightText: string;
  // Optional Tailwind bg-* class for this row's fill — used only when the
  // chart visualizes multiple distinct variables/categories (e.g. revenue
  // by channel, redemption mix) rather than one variable sliced by an
  // interchangeable dimension (e.g. revenue by property), which stays
  // greyscale via the existing selected/unselected default.
  barColorClassName?: string;
};

export function BarRowList({
  items,
  maxValue,
  onSelect,
  selectedId,
  minWidthPct = 3,
  emptyText = "—",
}: {
  items: BarRowDatum[];
  maxValue?: number;
  onSelect?: (id: string) => void;
  selectedId?: string | null;
  minWidthPct?: number;
  emptyText?: string;
}) {
  const max = maxValue ?? Math.max(...items.map((i) => i.value ?? 0), 1);

  return (
    <div className="flex flex-col">
      {items.map((item, i) => {
        const hasValue = item.value !== null;
        const widthPct = hasValue ? Math.max(minWidthPct, ((item.value as number) / max) * 100) : 0;
        const selected = onSelect && selectedId === item.id;

        const content = (
          <>
            <div className="flex items-center justify-between pb-2">
              <span className="text-[0.8125rem] text-text-primary">
                {item.label}
                {item.labelExtra && <span className="ml-1.5 inline-flex align-middle">{item.labelExtra}</span>}
                {item.sublabel && <span className="text-text-tertiary"> · {item.sublabel}</span>}
              </span>
              <span className="tabular-nums text-[0.8125rem] text-text-primary">
                {hasValue ? item.rightText : emptyText}
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-track">
              {hasValue && (
                <div
                  className={cn(
                    "seg-grow h-full rounded-full transition-[width] duration-500",
                    item.barColorClassName ?? (selected ? "bg-accent" : "bg-text-primary")
                  )}
                  style={{ width: `${widthPct}%` }}
                />
              )}
            </div>
          </>
        );

        const rowClass = cn(i > 0 && "border-t border-border pt-3", i < items.length - 1 && "mb-3");

        if (onSelect) {
          return (
            <button
              key={item.id}
              onClick={() => onSelect(item.id)}
              className={cn(rowClass, "-mx-2 rounded-lg px-2 text-left transition-colors hover:bg-surface-2")}
            >
              {content}
            </button>
          );
        }

        return (
          <div key={item.id} className={rowClass}>
            {content}
          </div>
        );
      })}
    </div>
  );
}

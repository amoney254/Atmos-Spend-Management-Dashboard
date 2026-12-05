"use client";

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { PhotoId } from "@/lib/photos";
import { Figure } from "./figure";

/**
 * A number tile on a photo (only sunset-clouds and reeds-dusk hold figures).
 * Label top-left, a glass button top-right on the label's line, the hero
 * <Figure> anchored bottom-left, then optional legend and bar slots. The tile
 * shows the photo's average color until the image arrives, then fades it in
 * from scale 1.06.
 */
export function PhotoTile({
  label,
  href,
  hrefLabel,
  value,
  className,
  aside,
  children,
}: {
  /** Kept for callers; tiles are now plain surfaces, so the photo is not drawn. */
  photo: PhotoId;
  label: string;
  /** The open button's destination (the detail page). */
  href?: string;
  hrefLabel?: string;
  /** Formatted hero value. */
  value?: string;
  preload?: boolean;
  sizes?: string;
  className?: string;
  /** Content to the right of the figure. */
  aside?: React.ReactNode;
  /** Legend row and bar, under the figure. */
  children?: React.ReactNode;
}) {
  return (
    <section
      data-card=""
      aria-label={label}
      className={cn("photo-tile info-surface relative isolate flex min-h-[17.5rem] flex-col overflow-hidden rounded-[1.375rem] bg-surface-1 p-5 text-text-primary shadow-card sm:p-6", className)}
    >
      <div className="flex items-center justify-between gap-3">
        <p className="text-[0.8125rem] font-normal text-text-secondary">{label}</p>
        {href && (
          <Link href={href} aria-label={hrefLabel ?? `Open ${label}`} className="-my-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-2 text-text-primary hover:bg-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30">
            <ArrowUpRight size="0.9375rem" strokeWidth={2} />
          </Link>
        )}
      </div>

      <div className="mt-auto flex flex-wrap items-end justify-between gap-6 pt-10">
        <div className="min-w-0 flex-1">
          {value && <Figure value={value} size="hero" />}
          {children}
        </div>
        {aside}
      </div>
    </section>
  );
}

/** Legend row under a hero figure: plain grey text, no colour dots. */
export function PhotoLegend({ items }: { items: { label: React.ReactNode; color?: string }[] }) {
  return (
    <ul className="mt-3.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[max(11px,0.75rem)] tabular-nums text-text-secondary">
      {items.map((i, n) => (
        <li key={n}>{i.label}</li>
      ))}
    </ul>
  );
}

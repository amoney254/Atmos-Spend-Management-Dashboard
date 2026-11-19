"use client";

import { useCallback, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { PHOTOS, type PhotoId } from "@/lib/photos";
import { Figure } from "./figure";

/**
 * A number tile on a photo (only sunset-clouds and reeds-dusk hold figures).
 * Label top-left, a glass button top-right on the label's line, the hero
 * <Figure> anchored bottom-left, then optional legend and bar slots. The tile
 * shows the photo's average color until the image arrives, then fades it in
 * from scale 1.06.
 */
export function PhotoTile({
  photo,
  label,
  href,
  hrefLabel,
  value,
  preload = false,
  sizes = "(min-width: 1024px) 60vw, 100vw",
  className,
  aside,
  children,
}: {
  photo: PhotoId;
  label: string;
  /** The glass button's destination (the detail page). */
  href?: string;
  hrefLabel?: string;
  /** Formatted hero value. */
  value?: string;
  /** Only the Overview hero preloads. */
  preload?: boolean;
  sizes?: string;
  className?: string;
  /** Content to the right of the figure (e.g. glass capsules). */
  aside?: React.ReactNode;
  /** Legend row and bar, under the figure. */
  children?: React.ReactNode;
}) {
  const p = PHOTOS[photo];
  const [loaded, setLoaded] = useState(false);
  // The server-rendered image can finish loading before hydration, so check on mount too.
  const imgRef = useCallback((img: HTMLImageElement | null) => {
    if (img?.complete && img.naturalWidth > 0) setLoaded(true);
  }, []);
  const shadow = p.bottomScrim ? "0 1px 24px rgba(0,0,0,.18)" : undefined;

  return (
    <section
      data-card=""
      aria-label={label}
      className={cn("photo-tile relative isolate flex min-h-[280px] flex-col overflow-hidden rounded-[22px] p-5 shadow-card sm:p-6", className)}
      style={{ backgroundColor: p.averageColor, color: p.textColor }}
    >
      <div className="absolute inset-0 -z-10 overflow-hidden" aria-hidden>
        <Image
          ref={imgRef}
          src={p.src}
          alt=""
          fill
          sizes={sizes}
          preload={preload}
          quality={75}
          onLoad={() => setLoaded(true)}
          className="photo-tile-img object-cover"
          data-loaded={loaded || undefined}
        />
        {p.bottomScrim && <div className="absolute inset-0 bg-gradient-to-b from-black/0 to-black/40" />}
      </div>

      <div className="flex items-center justify-between gap-3">
        <p className="text-[13px] font-medium" style={{ color: p.textSecondary, textShadow: shadow }}>
          {label}
        </p>
        {href && (
          <Link href={href} aria-label={hrefLabel ?? `Open ${label}`} className="glass-button -my-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70">
            <ArrowUpRight size={15} strokeWidth={2} />
          </Link>
        )}
      </div>

      <div className="mt-auto flex items-end justify-between gap-6 pt-10">
        <div className="min-w-0 flex-1">
          {value && (
            <div style={{ textShadow: shadow }}>
              <Figure value={value} size="hero" />
            </div>
          )}
          {children}
        </div>
        {aside}
      </div>
    </section>
  );
}

/** Legend row on a photo tile: 12px text, 6px dots, 14px under the figure. */
export function PhotoLegend({ items }: { items: { label: React.ReactNode; color: string }[] }) {
  return (
    <ul className="mt-3.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] tabular-nums text-white/85">
      {items.map((i, n) => (
        <li key={n} className="flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: i.color }} aria-hidden />
          {i.label}
        </li>
      ))}
    </ul>
  );
}

/** The 4px segmented bar under a photo-tile legend, spanning the inner width. */
export function PhotoBar({ segments, label }: { segments: { value: number; color: string }[]; label: string }) {
  const total = segments.reduce((s, x) => s + Math.max(0, x.value), 0) || 1;
  return (
    <div className="mt-3 flex h-1 w-full gap-[3px] overflow-hidden" role="img" aria-label={label}>
      {segments.map((s, i) =>
        s.value > 0 ? <span key={i} className="seg-grow h-full rounded-full" style={{ width: `${(s.value / total) * 100}%`, backgroundColor: s.color, ["--i" as string]: i }} /> : null
      )}
    </div>
  );
}

"use client";

import { useRef } from "react";
import { cn } from "@/lib/utils";
import { formatLike, parseFigure, splitFigure, type FigureParts } from "@/lib/figure";
import { useCountUp } from "@/hooks/use-count-up";

export type FigureSize = "hero" | "tile" | "stat";

// Numbers never wrap; long values step down a size, by character count.
const SIZE: Record<FigureSize, [string, string, string]> = {
  hero: ["figure-hero", "figure-hero-long", "figure-hero-longer"],
  tile: ["figure-tile", "figure-tile-long", "figure-tile-longer"],
  stat: ["figure-stat", "figure-stat-long", "figure-stat-longer"],
};
const LONG = 9;
const LONGER = 12;

function Parts({ parts }: { parts: FigureParts }) {
  return (
    <>
      {parts.sign && <span>{parts.sign}</span>}
      {parts.symbol && <span className="figure-symbol">{parts.symbol}</span>}
      <span>{parts.integer}</span>
      {parts.cents && <span className="figure-cents">{parts.cents}</span>}
      {parts.suffix && <span className="figure-suffix">{parts.suffix}</span>}
      {parts.unit && <span className="figure-unit">{` ${parts.unit}`}</span>}
    </>
  );
}

/**
 * Every hero, tile and stat number. Takes the formatted value ("$184.5K",
 * "$11,530.58", "33 days") and draws the currency symbol, cents, compact
 * suffix and unit smaller than the digits. Financial values render immediately;
 * callers may opt into counting up on first view and tweening
 * when the value changes (see useCountUp). Screen readers get the final value
 * as text; the drawn digits are aria-hidden.
 */
export function Figure({
  value,
  size = "stat",
  className,
  countUp = false,
}: {
  /** The formatted value. Anything that isn't a single number renders as plain text. */
  value: string;
  size?: FigureSize;
  className?: string;
  countUp?: boolean;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const spec = parseFigure(value);
  const animated = countUp && !!spec;
  const { value: frame, phase } = useCountUp(spec?.value ?? 0, ref);
  const final = splitFigure(value);
  const length = value.length;
  const sizeClass = SIZE[size][length >= LONGER ? 2 : length >= LONG ? 1 : 0];
  const drawing = animated && frame !== null && spec ? splitFigure(formatLike(spec, frame)) : null;

  return (
    <span ref={ref} className={cn("figure", sizeClass, className)} data-figure={size}>
      <span className="sr-only">{value}</span>
      <span aria-hidden className="relative inline-block" data-countup={animated ? phase : undefined}>
        <span className={drawing ? "invisible" : undefined}>
          <Parts parts={final} />
        </span>
        {drawing && (
          <span className="absolute left-0 top-0 whitespace-nowrap">
            <Parts parts={drawing} />
          </span>
        )}
      </span>
    </span>
  );
}

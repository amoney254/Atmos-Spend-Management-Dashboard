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
 * Big money on summary tiles reads shorter: "$1,432,858.62" draws as "$1.43M"
 * and "$9,448.92" as "$9.4k". Screen readers still get the exact value.
 * Pass `exact` where the precise amount is the point (a single invoice or expense).
 */
export function shortMoney(value: string): string {
  const m = /^([−-])?\$(\d[\d,]*(?:\.\d+)?)$/.exec(value.trim());
  if (!m) return value;
  const n = Number(m[2].replace(/,/g, ""));
  const sign = m[1] ? "−" : "";
  if (n >= 1_000_000_000) return `${sign}$${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${sign}$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${sign}$${(n / 1_000).toFixed(1)}k`;
  return value;
}

/**
 * Every hero, tile and stat number. Takes the formatted value ("$184.5K",
 * "$11,530.58", "33 days") and draws the currency symbol, cents, compact
 * suffix and unit smaller than the digits. Counts up on first view and tweens
 * when the value changes (see useCountUp). Screen readers get the final value
 * as text; the drawn digits are aria-hidden.
 */
export function Figure({
  value,
  size = "stat",
  className,
  countUp = true,
  exact = false,
}: {
  /** The formatted value. Anything that isn't a single number renders as plain text. */
  value: string;
  size?: FigureSize;
  className?: string;
  countUp?: boolean;
  /** Keep the full amount ("$16,780.40") instead of the short form. */
  exact?: boolean;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const full = value;
  value = exact ? value : shortMoney(value);
  const spec = parseFigure(value);
  const animated = countUp && !!spec;
  const { value: frame, phase } = useCountUp(spec?.value ?? 0, ref);
  const final = splitFigure(value);
  const length = value.length;
  const sizeClass = SIZE[size][length >= LONGER ? 2 : length >= LONG ? 1 : 0];
  const drawing = animated && frame !== null && spec ? splitFigure(formatLike(spec, frame)) : null;

  return (
    <span ref={ref} className={cn("figure", sizeClass, className)} data-figure={size}>
      <span className="sr-only">{full}</span>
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

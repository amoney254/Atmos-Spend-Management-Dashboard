// Splits a formatted figure ("$184.5K", "$11,530.58", "33 days", "12.4%") into
// the parts <Figure> draws at different sizes, and rebuilds the same format for
// any in-between value so a count-up settles on exactly the final string.

export type FigureParts = {
  sign: string;
  symbol: string;
  integer: string;
  /** ".58": drawn small and top-aligned. Only for money without a compact suffix. */
  cents: string;
  /** Compact suffix ("k", "M") or "%"/"×", drawn smaller on the baseline. */
  suffix: string;
  /** A unit word ("days"), drawn small after a thin space. */
  unit: string;
};

export type FigureSpec = {
  sign: string;
  symbol: string;
  value: number;
  decimals: number;
  grouping: boolean;
  suffix: string;
  unit: string;
};

const PATTERN = /^([−-])?(\$)?(\d[\d,]*(?:\.\d+)?)([KMBkmb%×])?(?:\s+([A-Za-z][A-Za-z ]*))?$/;

/** Reads a formatted figure. Returns null for anything that isn't a single number (dates, words). */
export function parseFigure(text: string): FigureSpec | null {
  const m = PATTERN.exec(text.trim());
  if (!m) return null;
  const [, sign = "", symbol = "", digits, suffix = "", unit = ""] = m;
  const decimals = digits.includes(".") ? digits.split(".")[1].length : 0;
  return {
    sign: sign ? "−" : "",
    symbol,
    value: Number(digits.replace(/,/g, "")),
    decimals,
    grouping: digits.includes(","),
    suffix: suffix === "K" ? "k" : suffix,
    unit,
  };
}

/** Formats `value` the same way as `spec` (same decimals, grouping, symbol, suffix, unit). */
export function formatLike(spec: FigureSpec, value: number): string {
  const n = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: spec.decimals,
    maximumFractionDigits: spec.decimals,
    useGrouping: spec.grouping,
  }).format(Math.abs(value));
  return `${spec.sign}${spec.symbol}${n}${spec.suffix}${spec.unit ? ` ${spec.unit}` : ""}`;
}

/** Splits a formatted figure into its drawn parts. Text that isn't a figure comes back whole as the integer. */
export function splitFigure(text: string): FigureParts {
  const spec = parseFigure(text);
  if (!spec) return { sign: "", symbol: "", integer: text, cents: "", suffix: "", unit: "" };
  const formatted = formatLike({ ...spec, sign: "", symbol: "", suffix: "", unit: "" }, spec.value);
  const splitCents = !!spec.symbol && !spec.suffix && spec.decimals > 0;
  const [int, frac] = formatted.split(".");
  return {
    sign: spec.sign,
    symbol: spec.symbol,
    integer: splitCents ? int : formatted,
    cents: splitCents ? `.${frac}` : "",
    suffix: spec.suffix,
    unit: spec.unit,
  };
}

/** The final string a figure draws: the input, with a compact "K" drawn as "k". */
export function figureText(text: string): string {
  const spec = parseFigure(text);
  return spec ? formatLike(spec, spec.value) : text;
}

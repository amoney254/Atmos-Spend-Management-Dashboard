// Lists inside fixed-height cards show as many fixed-height rows as fit, then
// a "View all" link, instead of stretching the card. Heights are in rem so the
// arithmetic holds at every root scale.

/** How many rows of `rowRem` fit in `availableRem`, leaving room for a "View all" line when some are hidden. */
export function fittedRows(availableRem: number, rowRem: number, total: number, viewAllRem: number): number {
  if (total <= 0 || availableRem <= 0) return 0;
  if (total * rowRem <= availableRem + 1e-6) return total;
  return Math.max(0, Math.min(total - 1, Math.floor((availableRem - viewAllRem + 1e-6) / rowRem)));
}

export type SplitInput = {
  availableRem: number;
  primary: { total: number; rowRem: number };
  secondary: { total: number; rowRem: number; headerRem: number };
  viewAllRem: number;
};

/**
 * Two stacked lists in one card (Needs you, then ΛTMOS is on it). The first
 * list gets the space it needs first, keeping room for the second list's
 * header and summary; the second shows as many items as still fit (zero is
 * fine) and always offers "View all".
 */
export function splitRows({ availableRem, primary, secondary, viewAllRem }: SplitInput): { primary: number; secondary: number } {
  const forPrimary = availableRem - secondary.headerRem - viewAllRem;
  const p = fittedRows(forPrimary, primary.rowRem, primary.total, viewAllRem);
  const usedPrimary = p * primary.rowRem + (p < primary.total ? viewAllRem : 0);
  const left = availableRem - usedPrimary - secondary.headerRem - viewAllRem;
  const s = Math.max(0, Math.min(secondary.total, Math.floor((left + 1e-6) / secondary.rowRem)));
  return { primary: p, secondary: s };
}

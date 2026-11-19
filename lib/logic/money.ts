/** Dollars → integer cents. */
export function toCents(usd: number): number {
  return Math.round(usd * 100);
}

export function fromCents(cents: number): number {
  return cents / 100;
}

/** Rounds half-up to the cent without float error ("1.005" → 1.01). */
export function roundHalfUpToCents(value: number): number {
  if (value < 0) return -roundHalfUpToCents(-value);
  return Number(`${Math.round(Number(`${value}e2`))}e-2`);
}

/** Sums dollar amounts on integer cents. */
export function sumMoney(values: number[]): number {
  return fromCents(values.reduce((s, v) => s + toCents(v), 0));
}

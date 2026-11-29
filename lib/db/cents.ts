// Money crosses the database boundary as integer cents. The UI still works in
// dollars (lib/types.ts), so every read and write goes through these helpers.
// Never multiply a float by 100 inline: 1.005 * 100 = 100.49999…

export type Cents = number;

function assertSafeCents(c: number, what: string): Cents {
  if (!Number.isSafeInteger(c)) throw new RangeError(`${what}: ${c} is not a safe integer number of cents`);
  return c;
}

/** Dollars → integer cents, rounded half away from zero on the decimal string (1.005 → 101). */
export function dollarsToCents(usd: number): Cents {
  if (!Number.isFinite(usd)) throw new RangeError(`dollarsToCents: ${usd} is not a finite amount`);
  const sign = usd < 0 ? -1 : 1;
  const abs = String(Math.abs(usd));
  // Very small or very large numbers print in exponent notation ("1e-7",
  // "1e+21"), where appending "e2" would parse as NaN. Those are far from any
  // half-cent boundary, so plain multiplication is exact enough: tiny values
  // round to 0 and huge ones fail the safe-integer check below.
  const cents = abs.includes("e") ? Math.round(Math.abs(usd) * 100) : Math.round(Number(`${abs}e2`));
  return assertSafeCents(sign * cents || 0, "dollarsToCents");
}

/** Integer cents (as Postgres/PostgREST returns them: number, numeric string or bigint) → dollars. */
export function centsToDollars(cents: number | string | bigint): number {
  const n = typeof cents === "bigint" ? Number(cents) : typeof cents === "string" ? Number(cents) : cents;
  assertSafeCents(n, "centsToDollars");
  return n / 100;
}

export function nullableCentsToDollars(cents: number | string | bigint | null | undefined): number | null {
  return cents === null || cents === undefined ? null : centsToDollars(cents);
}

export function nullableDollarsToCents(usd: number | null | undefined): Cents | null {
  return usd === null || usd === undefined ? null : dollarsToCents(usd);
}

export function sumCents(values: Cents[]): Cents {
  return assertSafeCents(values.reduce((s, v) => s + v, 0), "sumCents");
}

/** Rate (0.0157) → basis points (157). */
export function rateToBps(rate: number): number {
  return Math.round(rate * 10_000);
}

/**
 * amount × rate on integers, half-up: (cents × bps + 5,000) / 10,000.
 * Same formula as the CHECK on spend.flexpay_advances.fee_cents.
 */
export function feeCents(amountCents: Cents, rateBps: number): Cents {
  if (!Number.isSafeInteger(amountCents) || amountCents < 0) throw new RangeError(`feeCents: bad amount ${amountCents}`);
  if (!Number.isInteger(rateBps) || rateBps < 0) throw new RangeError(`feeCents: bad rate ${rateBps}`);
  return Math.floor((amountCents * rateBps + 5_000) / 10_000);
}

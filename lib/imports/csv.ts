/** Adapter-independent shape: source + stable source_id identify a purchase.
 * A future provider adapter must preserve this contract; it is not enabled here.
 */
export type CanonicalTransaction = {
  source: 'synthetic-csv-v1'; source_id: string; posted_on: string;
  merchant: string; amount_cents: number; currency: 'USD';
  category: 'supplies' | 'travel' | 'unknown';
};
export const CSV_HEADER = 'transaction_id,posted_on,merchant,amount,currency,category';
export function parseSyntheticCsv(csv: string): CanonicalTransaction[] {
  if (typeof csv !== 'string' || csv.length > 100_000) throw new Error('CSV must be at most 100 KB.');
  const lines = csv.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trimEnd().split('\n');
  if (lines.shift() !== CSV_HEADER || !lines.length || lines.length > 500) throw new Error('Use the documented header and 1–500 rows.');
  const ids = new Set<string>();
  return lines.map((line, i) => {
    const [source_id, posted_on, merchant, amount, currency, category, extra] = line.split(',');
    const fail = () => { throw new Error(`Invalid row ${i + 2}. Use the synthetic CSV format; IDs must be unique within a file.`); };
    if (extra !== undefined || !/^syn-[a-zA-Z0-9_-]{1,60}$/.test(source_id ?? '') || ids.has(source_id)
      || !/^\d{4}-\d{2}-\d{2}$/.test(posted_on ?? '') || !Number.isFinite(Date.parse(posted_on))
      || new Date(posted_on).toISOString().slice(0,10) !== posted_on || posted_on < '2020-01-01' || posted_on > '2100-12-31'
      || !/^Synthetic [a-zA-Z ]{1,60}$/.test(merchant ?? '') || !/^(0|[1-9]\d{0,6})\.\d{2}$/.test(amount ?? '')
      || currency !== 'USD' || !['supplies','travel','unknown'].includes(category)) return fail();
    const [whole, cents] = amount.split('.');
    const amount_cents = Number(whole) * 100 + Number(cents);
    if (amount_cents < 1 || amount_cents > 100_000_000) return fail();
    ids.add(source_id);
    return { source: 'synthetic-csv-v1', source_id, posted_on, merchant, amount_cents, currency, category } as CanonicalTransaction;
  });
}

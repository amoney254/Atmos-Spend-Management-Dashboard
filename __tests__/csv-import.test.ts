import { describe, it, expect } from 'vitest';
import { CSV_HEADER, parseSyntheticCsv } from '@/lib/imports/csv';
const row = 'syn-a,2026-12-01,Synthetic Supply,24.99,USD,supplies';
describe('synthetic CSV adapter', () => {
  it('uses integer cents and preserves identical purchases with distinct IDs', () => {
    const rows = parseSyntheticCsv(`${CSV_HEADER}\n${row}\n${row.replace('syn-a','syn-b')}\n`);
    expect(rows.map(r => r.amount_cents)).toEqual([2499,2499]);
    expect(rows.map(r => r.source_id)).toEqual(['syn-a','syn-b']);
  });
  it('rejects repeated IDs within one file', () => expect(() => parseSyntheticCsv(`${CSV_HEADER}\n${row}\n${row}`)).toThrow());
  it.each(['24.999','-1.00','1e2','0.00','1000000.01'])('rejects invalid money %s', amount => {
    expect(() => parseSyntheticCsv(`${CSV_HEADER}\n${row.replace('24.99',amount)}`)).toThrow();
  });
  it.each(['2026-02-30','2026-13-01'])('rejects invalid date %s', date => {
    expect(() => parseSyntheticCsv(`${CSV_HEADER}\n${row.replace('2026-12-01',date)}`)).toThrow();
  });
  it('rejects extra fields, non-synthetic merchants, unknown categories and currencies', () => {
    for (const value of [row+',secret', row.replace('Synthetic Supply','Real Merchant'), row.replace('supplies','other'), row.replace('USD','EUR')])
      expect(() => parseSyntheticCsv(`${CSV_HEADER}\n${value}`)).toThrow();
  });
});

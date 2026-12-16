'use client';
import { useActionState } from 'react';
import { importCsv } from './actions';
export function ImportForm({ approved }: { approved: boolean }) {
  const [message, action, pending] = useActionState(importCsv, '');
  return <form action={action} className="my-6 space-y-4 rounded-xl border p-5">
    {!approved ? <>
      <p>Approve policy <strong>usd-over-100-v1</strong>: USD purchases over $100.00 are flagged for review. Exactly $100.00 is within policy. Unknown categories also require review. This never blocks payments.</p>
      <label className="block"><input type="checkbox" name="approve" value="yes" required /> I explicitly approve this review policy for my company.</label>
    </> : <>
      <p>Import synthetic transactions. <a className="underline" href="/samples/synthetic-transactions.csv" download>Download sample CSV</a></p>
      <p className="text-sm">USD only, up to 500 rows / 100 KB. Keep transaction IDs stable across exports; use a different ID for every distinct purchase.</p>
      <label className="block">CSV file <input type="file" name="csv" accept=".csv,text/csv" required /></label>
      <label className="block"><input type="checkbox" name="synthetic" value="yes" required /> This contains synthetic data only, with no card, bank, or personal data.</label>
    </>}
    <button disabled={pending} className="rounded bg-black px-4 py-2 text-white disabled:opacity-50">{pending ? 'Saving…' : approved ? 'Import CSV' : 'Approve policy'}</button>
    <p role="status">{message}</p>
  </form>;
}

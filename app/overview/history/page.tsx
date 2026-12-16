import { AUTH_REQUIRED, DATA_SOURCE } from '@/lib/env';
import { requireViewer } from '@/lib/auth/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { ImportForm } from './import-form';
export default async function HistoryPage() {
  if (!AUTH_REQUIRED || DATA_SOURCE !== 'supabase') return <main className="p-8"><h1 className="text-2xl">Imported transaction history</h1><p>Durable imports require signed-in Supabase mode. See docs/CSV-IMPORT.md for local synthetic setup.</p></main>;
  const { membership } = await requireViewer();
  if (!['Admin', 'CFO'].includes(membership.role)) return <main className="p-8">Only an Admin or CFO can access company-wide imported history.</main>;
  const db = await createSupabaseServerClient();
  const [policy, history] = await Promise.all([
    db.from('import_policies').select('version,approved_at').eq('company_id', membership.companyId).maybeSingle(),
    db.from('import_transactions').select('*').eq('company_id', membership.companyId).order('posted_on', { ascending: false }).order('id').limit(100),
  ]);
  return <main className="space-y-4 p-8">
    <a className="underline" href="/overview">Back to overview</a>
    <h1 className="text-2xl font-semibold">Imported transaction history</h1>
    <p>Synthetic data · {membership.companyName} · latest 100 rows. Review flags are advisory; no payments are initiated or blocked.</p>
    {policy.error || history.error ? <p role="alert">History unavailable. Check the local migration and your MFA session.</p> : <>
      {policy.data && <p>Approved policy: {policy.data.version} · {policy.data.approved_at}</p>}
      <ImportForm approved={!!policy.data} />
      {!history.data?.length ? <p>No imported transactions yet.</p> : <div className="overflow-x-auto"><table className="w-full text-left text-sm">
        <thead><tr>{['Date / source ID','Merchant','Amount','Category','Review state','Why'].map(h => <th key={h} className="border-b p-3">{h}</th>)}</tr></thead>
        <tbody>{history.data.map(row => <tr key={row.id}>
          <td className="border-b p-3">{row.posted_on}<br />{row.source_id}</td><td className="border-b p-3">{row.merchant}</td>
          <td className="border-b p-3">USD {(row.amount_cents / 100).toFixed(2)}</td><td className="border-b p-3">{row.category}</td>
          <td className="border-b p-3">{row.review_state === 'pending_review' ? 'Pending review' : 'No flag'}</td><td className="border-b p-3">{row.policy_reason}</td>
        </tr>)}</tbody>
      </table></div>}
    </>}
  </main>;
}

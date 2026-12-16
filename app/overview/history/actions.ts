'use server';
import { requireViewer } from '@/lib/auth/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { parseSyntheticCsv } from '@/lib/imports/csv';
import { revalidatePath } from 'next/cache';

export async function importCsv(_previous: string, form: FormData): Promise<string> {
  const { membership } = await requireViewer();
  if (!['Admin', 'CFO'].includes(membership.role)) return 'Admin or CFO access is required.';
  const client = await createSupabaseServerClient();
  try {
    if (form.get('approve') === 'yes') {
      const { error } = await client.from('import_policies').insert({ company_id: membership.companyId });
      if (error && error.code !== '23505') return 'Policy approval failed. Check your role and MFA session.';
      revalidatePath('/overview/history');
      return 'Policy usd-over-100-v1 approved.';
    }
    if (form.get('synthetic') !== 'yes') return 'Confirm the file contains synthetic data only.';
    const file = form.get('csv');
    if (!(file instanceof File) || file.size > 100_000) return 'Choose a CSV file under 100 KB.';
    const rows = parseSyntheticCsv(await file.text());
    const { data, error } = await client.rpc('import_synthetic_csv', { p_company: membership.companyId, p_rows: rows });
    if (error) return error.code === '23505' ? 'An existing source ID has different content. Nothing was imported.' : 'Import failed. Check policy approval, permissions, MFA, and CSV format.';
    revalidatePath('/overview/history');
    return `${data} imported; ${rows.length - (data ?? 0)} already present.`;
  } catch (error) {
    return error instanceof Error ? error.message : 'Import failed.';
  }
}

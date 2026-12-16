import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CSV_HEADER } from '@/lib/imports/csv';
const mocks = vi.hoisted(() => ({ viewer: vi.fn(), rpc: vi.fn(), insert: vi.fn(), revalidate: vi.fn() }));
vi.mock('@/lib/auth/server', () => ({ requireViewer: mocks.viewer }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => ({ rpc: mocks.rpc, from: () => ({ insert: mocks.insert }) }) }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidate }));
import { importCsv } from '@/app/overview/history/actions';
function csvForm(confirmed = true) {
  const file = new File(['csv'], 'test.csv', { type: 'text/csv' });
  Object.defineProperty(file, 'text', { value: async () => `${CSV_HEADER}\nsyn-a,2026-12-01,Synthetic Shop,1.00,USD,unknown` });
  return { get: (key: string) => key === 'csv' ? file : key === 'synthetic' && confirmed ? 'yes' : null } as unknown as FormData;
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.viewer.mockResolvedValue({ membership: { companyId: 'trusted-company', role: 'Admin' } });
  mocks.rpc.mockResolvedValue({ data: 1, error: null });
  mocks.insert.mockResolvedValue({ error: null });
});
describe('import server boundary', () => {
  it('takes tenant from authenticated membership, converts money and revalidates history', async () => {
    expect(await importCsv('', csvForm())).toBe('1 imported; 0 already present.');
    expect(mocks.rpc).toHaveBeenCalledWith('import_synthetic_csv', { p_company: 'trusted-company', p_rows: [expect.objectContaining({ amount_cents: 100, category: 'unknown' })] });
    expect(mocks.revalidate).toHaveBeenCalledWith('/overview/history');
  });
  it('rejects viewer role before persistence', async () => {
    mocks.viewer.mockResolvedValue({ membership: { companyId: 'trusted-company', role: 'Viewer' } });
    expect(await importCsv('', csvForm())).toContain('Admin or CFO');
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it('requires synthetic acknowledgment', async () => {
    expect(await importCsv('', csvForm(false))).toContain('Confirm');
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it('only approves after explicit approval input, using trusted tenant', async () => {
    const form = new FormData(); form.set('approve','yes'); form.set('company_id','attacker-company');
    expect(await importCsv('', form)).toContain('approved');
    expect(mocks.insert).toHaveBeenCalledWith({ company_id: 'trusted-company' });
  });
  it('reports conflicts without exposing database details', async () => {
    mocks.rpc.mockResolvedValue({ error: { code: '23505', message: 'internal details' } });
    expect(await importCsv('', csvForm())).toBe('An existing source ID has different content. Nothing was imported.');
  });
  it('preserves authentication redirects', async () => {
    mocks.viewer.mockRejectedValue(new Error('NEXT_REDIRECT'));
    await expect(importCsv('', csvForm())).rejects.toThrow('NEXT_REDIRECT');
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  staff: vi.fn(),
  rpc: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock('@/lib/db/staff', () => ({
  CASHIER_ROLES: ['owner', 'manager', 'cashier'],
  getStaffContext: () => mocks.staff(),
}));
vi.mock('next/cache', () => ({ revalidatePath: (...args: unknown[]) => mocks.revalidatePath(...args) }));

import { recordInvoiceReprintAction } from './invoice-print-actions';

const INVOICE_ID = 'ee1bdc77-e632-40a2-b5f7-4c17139d6d85';

function signedIn(role = 'cashier') {
  return { role, supabase: { rpc: mocks.rpc } };
}

beforeEach(() => {
  mocks.staff.mockReset();
  mocks.rpc.mockReset();
  mocks.revalidatePath.mockReset();
  mocks.staff.mockResolvedValue(signedIn());
  mocks.rpc.mockResolvedValue({
    data: { copy_number: 2, is_duplicate: true },
    error: null,
  });
});

describe('recordInvoiceReprintAction', () => {
  it('rejects invalid inputs before resolving staff context', async () => {
    expect(await recordInvoiceReprintAction('T-4', 'a4')).toEqual({ ok: false, error: 'Invalid invoice id.' });
    expect(await recordInvoiceReprintAction(INVOICE_ID, 'bogus' as never)).toEqual({ ok: false, error: 'Unsupported print format.' });
    expect(mocks.staff).not.toHaveBeenCalled();
  });

  it('refuses unauthorized staff before the reprint RPC', async () => {
    mocks.staff.mockResolvedValue(signedIn('waiter'));
    expect(await recordInvoiceReprintAction(INVOICE_ID, 'a4')).toEqual({
      ok: false,
      error: 'Only owner, manager, or cashier can print official bills.',
    });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('returns the audited copy number', async () => {
    expect(await recordInvoiceReprintAction(INVOICE_ID, 'a4')).toEqual({
      ok: true,
      copyNumber: 2,
      isDuplicate: true,
    });
    expect(mocks.rpc).toHaveBeenCalledWith('record_invoice_reprint', {
      p_invoice_id: INVOICE_ID,
      p_format: 'a4',
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/invoice/${INVOICE_ID}`);
  });

  it('fails closed when audit storage is unavailable instead of claiming copy number one', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: 'Could not find the function record_invoice_reprint' } });
    expect(await recordInvoiceReprintAction(INVOICE_ID, 'a4')).toEqual({
      ok: false,
      error: 'Invoice copy history is not available on this database. No print was started.',
    });
  });

  it('rejects malformed audit responses rather than inventing copy metadata', async () => {
    mocks.rpc.mockResolvedValue({ data: { copy_number: '2', is_duplicate: 'true' }, error: null });
    expect(await recordInvoiceReprintAction(INVOICE_ID, 'pdf')).toEqual({
      ok: false,
      error: 'The server did not confirm a copy number. No print was started.',
    });
  });
});

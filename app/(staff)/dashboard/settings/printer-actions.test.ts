import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Settings → Printing & devices.
 *
 * Printers are the one settings write that reaches a kitchen device, so the
 * tests pin the two failure shapes: a refusal is a sentence and no RPC call,
 * and an RPC failure is surfaced verbatim rather than reported as a save.
 */

const mocks = vi.hoisted(() => ({
  staff: { result: null as unknown },
  rpc: vi.fn(async (): Promise<{ error: { message: string } | null }> => ({ error: null })),
  redirect: vi.fn(),
  revalidate: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    mocks.redirect(url);
    throw new Error(`redirect:${url}`);
  },
}));

vi.mock('next/cache', () => ({ revalidatePath: (path: string) => mocks.revalidate(path) }));

vi.mock('@/lib/db/staff', () => ({
  getStaffContextDetailed: () => Promise.resolve(mocks.staff.result),
}));

import { deletePrinterAction, reportPrinterStatusAction, savePrinterAction } from './printer-actions';

function signedIn(role = 'owner') {
  mocks.staff.result = {
    ok: true,
    context: { role, restaurantId: 'restaurant-1', supabase: { rpc: mocks.rpc } },
  };
}

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

const printer = (overrides: Record<string, string> = {}) =>
  form({
    name: 'Counter 80mm',
    role: 'counter',
    printerType: 'thermal',
    connectionType: 'windows_bridge',
    paperWidth: '80mm',
    bridgePrinterName: 'EPSON TM-T82',
    ...overrides,
  });

function refusedWith(fragment: string) {
  const url = decodeURIComponent(String(mocks.redirect.mock.calls.at(-1)?.[0] ?? ''));
  expect(url).toContain('error=');
  expect(url).toContain(fragment);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.rpc.mockResolvedValue({ error: null });
  signedIn();
});

describe('savePrinterAction', () => {
  it('refuses a cashier before calling the printer RPC', async () => {
    signedIn('cashier');
    await expect(savePrinterAction(printer())).rejects.toThrow('redirect:');
    refusedWith('Only an owner or manager');
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('refuses a one-character name', async () => {
    await expect(savePrinterAction(printer({ name: 'A' }))).rejects.toThrow('redirect:');
    refusedWith('between 2 and 60 characters');
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('requires a host for a network printer', async () => {
    await expect(
      savePrinterAction(printer({ connectionType: 'network_tcp', networkHost: '' })),
    ).rejects.toThrow('redirect:');
    refusedWith('LAN IP address or hostname');
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('refuses a port outside 1-65535', async () => {
    await expect(
      savePrinterAction(printer({ connectionType: 'network_tcp', networkHost: '192.168.1.40', networkPort: '70000' })),
    ).rejects.toThrow('redirect:');
    refusedWith('between 1 and 65535');
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('saves a bridge printer with the form values and the default flag', async () => {
    await expect(savePrinterAction(printer({ isDefault: 'on', autoPrintOnClose: 'on' }))).rejects.toThrow(
      'redirect:',
    );
    expect(mocks.rpc).toHaveBeenCalledWith('upsert_restaurant_printer', {
      p_restaurant_id: 'restaurant-1',
      p_printer_id: null,
      p_name: 'Counter 80mm',
      p_role: 'counter',
      p_printer_type: 'thermal',
      p_connection_type: 'windows_bridge',
      p_paper_width: '80mm',
      p_bridge_printer_name: 'EPSON TM-T82',
      p_network_host: null,
      p_network_port: null,
      p_is_default: true,
      p_auto_print_on_close: true,
      p_station_key: null,
      p_auto_print_kot: false,
    });
    expect(decodeURIComponent(String(mocks.redirect.mock.calls.at(-1)?.[0]))).toContain('Saved printer');
  });

  it('surfaces the RPC error instead of reporting a save', async () => {
    mocks.rpc.mockResolvedValue({ error: { message: 'printer_limit_reached' } });
    await expect(savePrinterAction(printer())).rejects.toThrow('redirect:');
    refusedWith('printer_limit_reached');
    expect(decodeURIComponent(String(mocks.redirect.mock.calls.at(-1)?.[0]))).not.toContain('notice=');
  });
});

describe('deletePrinterAction', () => {
  it('refuses a form without a printer id', async () => {
    await expect(deletePrinterAction(form({ printerId: '' }))).rejects.toThrow('redirect:');
    refusedWith('Select a printer to remove');
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('removes the chosen printer', async () => {
    await expect(deletePrinterAction(form({ printerId: 'printer-9' }))).rejects.toThrow('redirect:');
    expect(mocks.rpc).toHaveBeenCalledWith('delete_restaurant_printer', { p_printer_id: 'printer-9' });
    expect(decodeURIComponent(String(mocks.redirect.mock.calls.at(-1)?.[0]))).toContain('Printer removed');
  });
});

describe('reportPrinterStatusAction', () => {
  it('answers "sign in" instead of throwing when signed out', async () => {
    mocks.staff.result = { ok: false, reason: 'signed-out' };
    await expect(reportPrinterStatusAction({ printerId: 'printer-9', status: 'offline' })).resolves.toEqual({
      ok: false,
      error: 'Sign in required.',
    });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('returns the RPC failure to the caller', async () => {
    mocks.rpc.mockResolvedValue({ error: { message: 'printer_not_found' } });
    await expect(reportPrinterStatusAction({ printerId: 'printer-9', status: 'connected' })).resolves.toEqual({
      ok: false,
      error: 'printer_not_found',
    });
  });

  it('reports success after the write', async () => {
    await expect(reportPrinterStatusAction({ printerId: 'printer-9', status: 'connected' })).resolves.toEqual({
      ok: true,
    });
    expect(mocks.rpc).toHaveBeenCalledWith('record_restaurant_printer_status', {
      p_printer_id: 'printer-9',
      p_status: 'connected',
      p_error: null,
    });
    expect(mocks.revalidate).toHaveBeenCalledWith('/cashier');
  });
});

// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoKotTickets } from '@/lib/kot';
import type { PrinterSummary } from '@/lib/db/printers';

const mocks = vi.hoisted(() => ({
  claim: vi.fn(),
  record: vi.fn(),
  send: vi.fn(),
}));
vi.mock('@/app/(staff)/dashboard/kot/actions', () => ({
  claimKotAutoPrintAction: (...args: unknown[]) => mocks.claim(...args),
  recordKotPrintAction: (...args: unknown[]) => mocks.record(...args),
}));
vi.mock('@/lib/print-bridge', () => ({
  buildThermalKotJob: vi.fn(() => ({ idempotencyKey: 'kot:test:copy-1' })),
  getConfiguredPrintBridgeUrl: () => 'http://127.0.0.1:19800',
  sendKotToLocalPrintBridge: (...args: unknown[]) => mocks.send(...args),
}));

import { KotAutoPrintWatcher } from './KotAutoPrintWatcher';

let host: HTMLDivElement;
let root: Root;
const ticket = demoKotTickets()[0];
const printer: PrinterSummary = {
  id: 'printer-1',
  name: 'Kitchen 80mm',
  role: 'kitchen',
  printerType: 'thermal',
  connectionType: 'windows_bridge',
  paperWidth: '80mm',
  bridgePrinterName: 'Kitchen',
  networkHost: null,
  networkPort: null,
  isDefault: false,
  autoPrintOnClose: false,
  stationKey: 'kitchen',
  autoPrintKot: true,
  status: 'connected',
  lastSeenAt: null,
  lastError: null,
};

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  mocks.claim.mockReset().mockResolvedValue({ ok: true, claimed: true, copyNumber: 1 });
  mocks.record.mockReset().mockResolvedValue({ ok: true, printCount: 1, isReprint: false, autoPrintStatus: 'printed' });
  mocks.send.mockReset().mockResolvedValue({ ok: true, state: 'queued', message: 'Queued' });
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ hasAutoPrinters: true, tickets: [ticket], printers: [printer] }),
    }),
  );
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

async function mountAndFlush() {
  await act(async () => {
    root.render(<KotAutoPrintWatcher />);
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

describe('KotAutoPrintWatcher print audit', () => {
  it('does not record a still-queued bridge job as printed', async () => {
    await mountAndFlush();

    expect(mocks.claim).toHaveBeenCalledWith(ticket.id);
    expect(mocks.send).toHaveBeenCalledOnce();
    expect(mocks.record).not.toHaveBeenCalled();
    expect(host.textContent).toContain('Print not confirmed');
    expect(host.textContent).toContain('The bridge accepted this KOT but has not confirmed printing yet');
  });

  it('shows an unconfirmed warning when the bridge completed but audit save failed', async () => {
    mocks.send.mockResolvedValueOnce({ ok: true, state: 'completed', message: 'Printed' });
    mocks.record.mockResolvedValueOnce({ ok: false, error: 'database unavailable' });

    await mountAndFlush();

    expect(mocks.record).toHaveBeenCalledWith({
      ticketId: ticket.id,
      channel: 'bridge_auto',
      ok: true,
      printerId: printer.id,
      printerName: printer.name,
    });
    expect(host.textContent).toContain('Print not confirmed');
    expect(host.textContent).toContain('print record could not be confirmed');
  });

  it('surfaces a pending-API failure and pauses before claiming any tickets', async () => {
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: false,
      status: 503,
      json: async () => ({ error: 'Saved printer settings could not be read. KOT auto-print is paused.' }),
    } as Response);

    await mountAndFlush();

    expect(host.textContent).toContain('Auto-print paused');
    expect(host.textContent).toContain('Saved printer settings could not be read');
    expect(host.textContent).toContain('Open KOT board');
    expect(mocks.claim).not.toHaveBeenCalled();
    expect(mocks.send).not.toHaveBeenCalled();
  });
});

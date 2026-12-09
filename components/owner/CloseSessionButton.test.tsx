// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  checkout: vi.fn(),
  audit: vi.fn(),
  reportPrinterStatus: vi.fn(),
  sendToPrinter: vi.fn(),
  push: vi.fn(),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock('@/app/(staff)/dashboard/actions', () => ({ checkoutSessionAction: (...args: unknown[]) => mocks.checkout(...args) }));
vi.mock('@/app/(staff)/dashboard/invoice-print-actions', () => ({ recordInvoiceReprintAction: (...args: unknown[]) => mocks.audit(...args) }));
vi.mock('@/app/(staff)/dashboard/settings/printer-actions', () => ({ reportPrinterStatusAction: (...args: unknown[]) => mocks.reportPrinterStatus(...args) }));
vi.mock('@/lib/print-bridge', () => ({
  DEFAULT_BRIDGE_URL: 'http://127.0.0.1:3789',
  readLocalBridgeConfig: () => ({ url: 'http://127.0.0.1:3789', token: null, preferredPrinterName: null }),
  sendToLocalPrintBridge: (...args: unknown[]) => mocks.sendToPrinter(...args),
}));

import { CloseSessionButton } from './CloseSessionButton';

const printer = {
  id: 'printer-1',
  name: 'Front desk',
  role: 'counter' as const,
  printerType: 'thermal' as const,
  connectionType: 'windows_bridge' as const,
  paperWidth: '80mm' as const,
  bridgePrinterName: null,
  networkHost: null,
  networkPort: null,
  isDefault: true,
  autoPrintOnClose: true,
  stationKey: null,
  autoPrintKot: false,
  status: 'connected' as const,
  lastSeenAt: null,
  lastError: null,
};

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  mocks.checkout.mockReset();
  mocks.audit.mockReset();
  mocks.reportPrinterStatus.mockReset();
  mocks.sendToPrinter.mockReset();
  mocks.push.mockReset();
  mocks.checkout.mockResolvedValue({
    ok: true,
    invoiceId: 'invoice-1',
    invoiceUrl: '/invoice/invoice-1',
    irpStatus: 'not_required',
    printJob: { invoiceId: 'invoice-1' },
  });
  mocks.audit.mockResolvedValue({ ok: false, error: 'copy log unavailable' });
  mocks.reportPrinterStatus.mockResolvedValue({ ok: true });
  mocks.sendToPrinter.mockResolvedValue({ ok: true, message: 'Sent to printer.' });
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

async function issueToAutoPrinter() {
  await act(async () => {
    host.querySelector<HTMLButtonElement>('[data-checkout-session]')?.click();
  });
  await act(async () => {
    [...host.querySelectorAll('button')].find((button) => button.textContent?.includes('Close & issue'))?.click();
  });
}

describe('CloseSessionButton auto-print copy audit', () => {
  it('does not start an automatic print when its audit record cannot be written', async () => {
    act(() => root.render(
      <CloseSessionButton sessionId="session-1" table="T1" outstandingPaise={0} printers={[printer]} />,
    ));

    await issueToAutoPrinter();

    expect(mocks.audit).toHaveBeenCalledWith('invoice-1', 'escpos');
    expect(mocks.sendToPrinter).not.toHaveBeenCalled();
    expect(host.textContent).toContain('Print was not started because the copy could not be audited: copy log unavailable');
    expect(host.querySelector('a[href="/invoice/invoice-1"]')).not.toBeNull();
  });

  it('writes the copy number before sending the matching auto-print job', async () => {
    mocks.audit.mockResolvedValue({ ok: true, copyNumber: 3, isDuplicate: true });
    act(() => root.render(
      <CloseSessionButton sessionId="session-1" table="T1" outstandingPaise={0} printers={[printer]} />,
    ));

    await issueToAutoPrinter();

    expect(mocks.audit).toHaveBeenCalledWith('invoice-1', 'escpos');
    expect(mocks.sendToPrinter).toHaveBeenCalledOnce();
    expect(mocks.audit.mock.invocationCallOrder[0]).toBeLessThan(mocks.sendToPrinter.mock.invocationCallOrder[0]);
    expect(mocks.sendToPrinter.mock.calls[0][0]).toMatchObject({
      invoiceId: 'invoice-1',
      copyNumber: 3,
      isDuplicate: true,
      idempotencyKey: 'invoice-1:copy-3',
    });
    expect(host.textContent).toContain('Issued & printed to Front desk as copy #3.');
  });
});

// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ attempt: vi.fn(), cancel: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock('@/app/invoice/[id]/einvoice-actions', () => ({
  attemptEinvoiceAction: (...args: unknown[]) => mocks.attempt(...args),
  cancelEinvoiceAction: (...args: unknown[]) => mocks.cancel(...args),
}));

import { EinvoiceAttemptButton } from './EinvoiceAttemptButton';

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  mocks.attempt.mockReset();
  mocks.cancel.mockReset();
  mocks.refresh.mockReset();
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe('EinvoiceAttemptButton attempt feedback', () => {
  it('keeps the sandbox result visible instead of reloading away the warning', async () => {
    mocks.attempt.mockResolvedValue({
      ok: true,
      outcome: 'accepted',
      recorded: true,
      invoiceNumber: 'INV/26-27/000001',
      irn: 'a'.repeat(64),
      message: 'Offline sandbox accepted this payload; the IRN is not valid and the document remains IRN-pending.',
    });
    act(() => root.render(<EinvoiceAttemptButton invoiceId="invoice-1" irpStatus="pending" />));

    await act(async () => {
      const button = [...host.querySelectorAll('button')].find((node) => node.textContent?.includes('Attempt e-Invoice'));
      button?.click();
    });

    expect(host.textContent).toContain('Offline sandbox accepted this payload');
    expect(host.textContent).toContain('document remains IRN-pending');
    expect(mocks.refresh).toHaveBeenCalledOnce();
  });

  it('refreshes after a live acceptance and keeps feedback when the invoice becomes generated', async () => {
    mocks.attempt.mockResolvedValue({
      ok: true,
      outcome: 'accepted',
      recorded: true,
      invoiceNumber: 'INV/26-27/000001',
      irn: 'c'.repeat(64),
      message: 'IRN registered with NIC. Ack #12345.',
    });
    act(() => root.render(<EinvoiceAttemptButton invoiceId="invoice-1" irpStatus="pending" />));

    await act(async () => {
      const button = [...host.querySelectorAll('button')].find((node) => node.textContent?.includes('Attempt e-Invoice'));
      button?.click();
    });
    expect(mocks.refresh).toHaveBeenCalledOnce();

    act(() => root.render(<EinvoiceAttemptButton invoiceId="invoice-1" irpStatus="generated" />));
    expect(host.textContent).toContain('IRN registered with NIC. Ack #12345.');
    expect(host.textContent).toContain('Cancel IRN (24h)');
    expect(host.querySelector('[role="status"]')?.className).toContain('text-gink-64');
  });

  it('refreshes after cancellation and preserves confirmation when the IRP state becomes cancelled', async () => {
    mocks.cancel.mockResolvedValue({ ok: true, message: 'IRN cancelled with IRP and recorded on this invoice.' });
    act(() => root.render(<EinvoiceAttemptButton invoiceId="invoice-1" irpStatus="generated" />));

    await act(async () => {
      [...host.querySelectorAll('button')].find((node) => node.textContent?.includes('Cancel IRN (24h)'))?.click();
    });
    const remark = host.querySelector('input[aria-label="IRP cancel remark"]') as HTMLInputElement;
    await act(async () => {
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setValue?.call(remark, 'Duplicate registration');
      remark.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => {
      [...host.querySelectorAll('button')].find((node) => node.textContent?.includes('Confirm IRN cancellation'))?.click();
    });

    expect(mocks.cancel).toHaveBeenCalledWith({ invoiceId: 'invoice-1', reasonCode: '2', remark: 'Duplicate registration' });
    expect(mocks.refresh).toHaveBeenCalledOnce();
    act(() => root.render(<EinvoiceAttemptButton invoiceId="invoice-1" irpStatus="cancelled" />));
    expect(host.textContent).toContain('IRN cancelled with IRP and recorded on this invoice.');
    expect(host.textContent).not.toContain('Confirm IRN cancellation');
  });

  it('styles a recorded provider rejection as an unresolved outcome, not a success', async () => {
    mocks.attempt.mockResolvedValue({
      ok: true,
      outcome: 'rejected',
      recorded: true,
      invoiceNumber: 'INV/26-27/000001',
      irn: null,
      message: 'The provider rejected the document. Fix the cause and retry.',
    });
    act(() => root.render(<EinvoiceAttemptButton invoiceId="invoice-1" irpStatus="pending" />));

    await act(async () => {
      [...host.querySelectorAll('button')].find((node) => node.textContent?.includes('Attempt e-Invoice'))?.click();
    });

    expect(host.querySelector('[role="status"]')?.className).toContain('text-[var(--p-due)]');
    expect(host.textContent).toContain('Fix the cause and retry.');
    expect(mocks.refresh).toHaveBeenCalledOnce();
  });

  it('keeps an accepted-but-unrecorded provider outcome visible for reconciliation', async () => {
    mocks.attempt.mockResolvedValue({
      ok: true,
      outcome: 'accepted',
      recorded: false,
      invoiceNumber: 'INV/26-27/000001',
      irn: 'b'.repeat(64),
      message: 'Provider accepted the document, but recording the attempt failed. Keep the IRN and tell your operator.',
    });
    act(() => root.render(<EinvoiceAttemptButton invoiceId="invoice-1" irpStatus="pending" />));

    await act(async () => {
      const button = [...host.querySelectorAll('button')].find((node) => node.textContent?.includes('Attempt e-Invoice'));
      button?.click();
    });

    expect(host.textContent).toContain('recording the attempt failed');
    expect(host.querySelector('[role="status"]')).not.toBeNull();
  });
});

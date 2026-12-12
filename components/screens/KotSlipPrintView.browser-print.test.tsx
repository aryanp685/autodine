// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoKotTickets } from '@/lib/kot';

const mocks = vi.hoisted(() => ({ record: vi.fn() }));
vi.mock('@/app/(staff)/dashboard/kot/actions', () => ({
  recordKotPrintAction: (...args: unknown[]) => mocks.record(...args),
}));

import { KotSlipPrintView } from './KotSlipPrintView';

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  mocks.record.mockReset().mockResolvedValue({
    ok: true,
    printCount: 1,
    isReprint: false,
    autoPrintStatus: 'printed',
  });
  Object.defineProperty(window, 'print', { configurable: true, value: vi.fn() });
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe('browser KOT print confirmation', () => {
  it('does not mark a slip printed until the operator confirms the dialog result', async () => {
    const ticket = demoKotTickets()[0];
    act(() => root.render(<KotSlipPrintView tickets={[ticket]} live />));

    await act(async () => {
      [...host.querySelectorAll('button')].find((button) => button.textContent === 'Print')?.click();
    });

    expect(window.print).toHaveBeenCalledOnce();
    expect(host.textContent).toContain('The browser cannot tell whether you printed or canceled');
    expect(mocks.record).not.toHaveBeenCalled();

    await act(async () => {
      [...host.querySelectorAll('button')].find((button) => button.textContent === 'Yes, mark printed')?.click();
    });

    expect(mocks.record).toHaveBeenCalledWith({
      ticketId: ticket.id,
      channel: 'browser',
      ok: true,
      printerName: 'Browser 80mm',
    });
    expect(host.textContent).toContain('Print confirmed for 1 slip.');
  });

  it('leaves the print audit untouched when the operator canceled the dialog', async () => {
    act(() => root.render(<KotSlipPrintView tickets={[demoKotTickets()[0]]} live />));

    await act(async () => {
      [...host.querySelectorAll('button')].find((button) => button.textContent === 'Print')?.click();
    });
    await act(async () => {
      [...host.querySelectorAll('button')].find((button) => button.textContent === 'No, I canceled')?.click();
    });

    expect(mocks.record).not.toHaveBeenCalled();
    expect(host.textContent).toContain('No print was recorded.');
  });

  it('requires manual width selection and suppresses auto-print after a settings read failure', async () => {
    const ticket = demoKotTickets()[0];
    act(() => root.render(
      <KotSlipPrintView
        tickets={[ticket]}
        autoPrint
        live
        printerSettingsUnavailable
      />,
    ));

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 300));
    });

    const printButton = [...host.querySelectorAll('button')].find((button) => button.textContent === 'Print') as HTMLButtonElement;
    expect(window.print).not.toHaveBeenCalled();
    expect(printButton.disabled).toBe(true);

    await act(async () => {
      [...host.querySelectorAll('button')].find((button) => button.textContent === '58mm')?.click();
    });
    expect(printButton.disabled).toBe(false);

    await act(async () => printButton.click());
    expect(window.print).toHaveBeenCalledOnce();
    expect(host.textContent).toContain('The browser cannot tell whether you printed or canceled');
    expect(mocks.record).not.toHaveBeenCalled();
  });
});

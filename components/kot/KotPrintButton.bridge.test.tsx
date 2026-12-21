// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrinterSummary } from '@/lib/db/printers';
import { demoKotTickets } from '@/lib/kot';

const mocks = vi.hoisted(() => ({
  bridgeUrl: vi.fn(),
  build: vi.fn(),
  send: vi.fn(),
  getOrder: vi.fn(),
  record: vi.fn(),
}));
vi.mock('@/lib/print-bridge', () => ({
  buildThermalKotJob: (...args: unknown[]) => mocks.build(...args),
  getConfiguredPrintBridgeUrl: (...args: unknown[]) => mocks.bridgeUrl(...args),
  sendKotToLocalPrintBridge: (...args: unknown[]) => mocks.send(...args),
}));
vi.mock('@/app/(staff)/dashboard/kot/actions', () => ({
  getOrderKotsForPrintAction: (...args: unknown[]) => mocks.getOrder(...args),
  recordKotPrintAction: (...args: unknown[]) => mocks.record(...args),
}));

import { KotTicketPrintButton, OrderKotPrintButton } from './KotPrintButton';

let host: HTMLDivElement;
let root: Root;

function printer(overrides: Partial<PrinterSummary>): PrinterSummary {
  return {
    id: 'printer-1',
    name: 'Kitchen printer',
    role: 'kitchen',
    printerType: 'thermal',
    connectionType: 'windows_bridge',
    paperWidth: '80mm',
    bridgePrinterName: 'Kitchen',
    networkHost: null,
    networkPort: null,
    isDefault: false,
    autoPrintOnClose: false,
    stationKey: null,
    autoPrintKot: false,
    status: 'connected',
    lastSeenAt: null,
    lastError: null,
    ...overrides,
  };
}

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  mocks.bridgeUrl.mockReset().mockReturnValue('http://127.0.0.1:19800');
  mocks.build.mockReset().mockImplementation((ticket: unknown) => ticket);
  mocks.send.mockReset().mockResolvedValue({ ok: true, state: 'completed', message: 'Printed' });
  mocks.getOrder.mockReset();
  mocks.record.mockReset().mockResolvedValue({
    ok: true,
    printCount: 1,
    isReprint: false,
    autoPrintStatus: 'printed',
  });
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
});

describe('KOT manual bridge buttons', () => {
  it('does not record a still-queued single slip as printed', async () => {
    const ticket = demoKotTickets()[0];
    mocks.send.mockResolvedValueOnce({ ok: true, state: 'queued', message: 'Queued' });
    act(() => root.render(<KotTicketPrintButton ticket={ticket} printers={[printer({})]} live />));

    await act(async () => {
      host.querySelector('button')?.click();
    });

    expect(mocks.send).toHaveBeenCalledOnce();
    expect(mocks.record).not.toHaveBeenCalled();
    expect(host.textContent).toContain('still queued at the Print Bridge');
    expect(host.textContent).toContain('Refresh KOT status');
    expect((host.querySelector('button') as HTMLButtonElement).disabled).toBe(true);
  });

  it('does not offer another print action while a bridge outcome is unconfirmed', async () => {
    const ticket = demoKotTickets()[0];
    mocks.send.mockResolvedValueOnce({ ok: false, state: 'unconfirmed', error: 'Bridge timed out.' });
    act(() => root.render(<KotTicketPrintButton ticket={ticket} printers={[printer({})]} live />));

    await act(async () => {
      host.querySelector('button')?.click();
    });

    expect(mocks.record).not.toHaveBeenCalled();
    expect((host.querySelector('button') as HTMLButtonElement).disabled).toBe(true);
    expect(host.textContent).toContain('Refresh KOT status');
    expect(host.textContent).not.toContain('Browser print');
  });

  it('opens the browser slip for an unpaired station even with a configured bridge URL', async () => {
    const ticket = demoKotTickets()[0];
    const open = vi.spyOn(window, 'open').mockReturnValue({ opener: null } as Window);
    act(() => root.render(<KotTicketPrintButton ticket={ticket} printers={[]} live />));
    await act(async () => { host.querySelector('button')!.click(); });
    expect(open.mock.calls[0][0]).toContain('/kot/' + ticket.id);
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.record).not.toHaveBeenCalled();
  });

  it('clears the blocked-popup message when browser fallback successfully opens', async () => {
    const ticket = demoKotTickets()[0];
    vi.spyOn(window, 'open').mockReturnValueOnce(null).mockReturnValueOnce({ opener: null } as Window);
    act(() => root.render(<KotTicketPrintButton ticket={ticket} printers={[]} live />));
    await act(async () => { host.querySelector('button')!.click(); });
    expect(host.querySelector('[role="alert"]')).toBeTruthy();
    const fallback = [...host.querySelectorAll('button')].find(button => button.textContent === 'Browser print');
    await act(async () => { fallback!.click(); });
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(mocks.record).not.toHaveBeenCalled();
  });

  it('opens a settings-error slip for manual width selection without auto-printing', async () => {
    const ticket = demoKotTickets()[0];
    mocks.bridgeUrl.mockReturnValue(null);
    const popup = { opener: window, location: { href: 'about:blank' } } as unknown as Window;
    const open = vi.spyOn(window, 'open').mockReturnValue(popup);
    act(() => root.render(
      <KotTicketPrintButton ticket={ticket} printerUnavailable live />,
    ));

    await act(async () => {
      host.querySelector('button')?.click();
    });

    const path = open.mock.calls[0][0] as string;
    expect(path).toBe(`/kot/${encodeURIComponent(ticket.id)}`);
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it('does not let a queued order batch be retried from the same button', async () => {
    const ticket = { ...demoKotTickets()[0], printCount: 0 };
    const popup = {
      opener: window,
      location: { href: 'about:blank', replace: vi.fn() },
      close: vi.fn(),
    } as unknown as Window;
    vi.spyOn(window, 'open').mockReturnValue(popup);
    mocks.getOrder.mockResolvedValueOnce({
      ok: true,
      tickets: [ticket],
      printers: [printer({ stationKey: 'kitchen' })],
    });
    mocks.send.mockResolvedValueOnce({ ok: true, state: 'queued', message: 'Queued' });
    act(() => root.render(<OrderKotPrintButton orderId={ticket.orderId} live />));

    await act(async () => {
      host.querySelector('button')?.click();
    });
    await act(async () => {
      host.querySelector('button')?.click();
    });

    expect(mocks.getOrder).toHaveBeenCalledOnce();
    expect(mocks.send).toHaveBeenCalledOnce();
    expect(mocks.record).not.toHaveBeenCalled();
    expect(host.textContent).toContain('Open KOT board');
    expect((host.querySelector('button') as HTMLButtonElement).disabled).toBe(true);
  });

  it('routes an unavailable printer configuration to manual sizing, not auto-print', async () => {
    const ticket = { ...demoKotTickets()[0], printCount: 0 };
    const popup = {
      opener: window,
      location: { href: 'about:blank', replace: vi.fn() },
      close: vi.fn(),
    } as unknown as Window;
    vi.spyOn(window, 'open').mockReturnValue(popup);
    mocks.getOrder.mockResolvedValueOnce({
      ok: true,
      tickets: [ticket],
      printers: [],
      printerUnavailable: 'Saved printers could not be read.',
    });
    act(() => root.render(<OrderKotPrintButton orderId={ticket.orderId} live />));

    await act(async () => {
      host.querySelector('button')?.click();
    });

    const path = (popup.location.replace as ReturnType<typeof vi.fn>).mock.calls[0][0] as string;
    const url = new URL(path, 'https://autodine.example');
    expect(url.searchParams.get('ticket')).toBe(ticket.id);
    expect(url.searchParams.has('auto')).toBe(false);
    expect(url.searchParams.has('width')).toBe(false);
    expect(mocks.send).not.toHaveBeenCalled();
    expect((host.querySelector('button') as HTMLButtonElement).disabled).toBe(true);
  });

  it('sends only browser-printer tickets to the fallback page in a mixed order batch', async () => {
    const [base, second] = demoKotTickets();
    const bridgeTicket = {
      ...base,
      id: '00000000-0000-4000-8000-000000000001',
      stationKey: 'kitchen' as const,
      printCount: 0,
    };
    const browserTicket = {
      ...second,
      id: '00000000-0000-4000-8000-000000000002',
      stationKey: 'tandoor' as const,
      printCount: 0,
    };
    const popup = {
      opener: window,
      location: { href: 'about:blank', replace: vi.fn() },
      close: vi.fn(),
    } as unknown as Window;
    vi.spyOn(window, 'open').mockReturnValue(popup);
    mocks.getOrder.mockResolvedValueOnce({
      ok: true,
      tickets: [bridgeTicket, browserTicket],
      printers: [
        printer({ id: 'kitchen', stationKey: 'kitchen', connectionType: 'windows_bridge' }),
        printer({ id: 'tandoor', stationKey: 'tandoor', connectionType: 'browser_os', paperWidth: '58mm' }),
      ],
    });

    act(() => root.render(<OrderKotPrintButton orderId={bridgeTicket.orderId} live />));
    await act(async () => {
      host.querySelector('button')?.click();
    });

    expect(mocks.send).toHaveBeenCalledOnce();
    expect(mocks.send.mock.calls[0][0]).toMatchObject({ id: bridgeTicket.id });
    expect(mocks.record).toHaveBeenCalledOnce();
    expect(mocks.record.mock.calls[0][0]).toMatchObject({ ticketId: bridgeTicket.id, ok: true });
    const fallbackPath = (popup.location.replace as ReturnType<typeof vi.fn>).mock.calls[0][0] as string;
    const fallbackUrl = new URL(fallbackPath, 'https://autodine.example');
    expect(fallbackUrl.searchParams.getAll('ticket')).toEqual([browserTicket.id]);
    expect(fallbackUrl.searchParams.has('width')).toBe(false);
  });
});

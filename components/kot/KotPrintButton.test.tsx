import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  buildOrderKotPrintPath,
  KotTicketPrintButton,
  resolvePrintCount,
  splitKotPrintBatch,
} from './KotPrintButton';
import type { KotTicketSummary } from '@/lib/kot';
import type { PrinterSummary } from '@/lib/db/printers';

const ticket: KotTicketSummary = {
  id: 'k1',
  orderId: 'o1',
  kotNumber: 1,
  splitSuffix: 'A',
  kotCode: 'KOT-K1',
  stationKey: 'kitchen',
  ticketType: 'new',
  orderCode: 'ORD-K1',
  tableLabel: 'T1',
  orderChannel: 'dine-in',
  customerNote: null,
  printCount: 2,
  lastPrintedAt: '2026-12-08T12:05:00Z',
  lastPrinterName: 'Pass 80mm',
  autoPrintStatus: 'printed',
  autoPrintError: null,
  createdAt: '2026-12-08T12:00:00Z',
  createdAtLabel: '12:00',
  restaurantName: 'The Urban Table',
  items: [{ id: 'i1', name: 'Paneer Tikka', variant: null, addons: [], isVeg: true, qtyDelta: 1 }],
};

function printer(overrides: Partial<PrinterSummary>): PrinterSummary {
  return {
    id: 'printer',
    name: 'Printer',
    role: 'kitchen',
    printerType: 'thermal',
    connectionType: 'windows_bridge',
    paperWidth: '80mm',
    bridgePrinterName: null,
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

describe('resolvePrintCount', () => {
  it('takes the server count when a copy was printed elsewhere', () => {
    // The button mounted at 0, then the 15-second refresh delivered 2.
    expect(resolvePrintCount(0, 2)).toBe(2);
  });

  it('never drops back when the local count is ahead', () => {
    expect(resolvePrintCount(3, 2)).toBe(3);
  });
});

describe('order KOT print routing', () => {
  it('keeps browser/OS fallback scoped to only its tickets in a mixed printer batch', () => {
    const browserTicket = { ...ticket, id: 'k2', stationKey: 'tandoor' as const, printCount: 0 };
    const routes = splitKotPrintBatch(
      [ticket, browserTicket],
      [
        printer({ id: 'kitchen', stationKey: 'kitchen', connectionType: 'windows_bridge' }),
        printer({ id: 'tandoor', stationKey: 'tandoor', connectionType: 'browser_os', paperWidth: '58mm' }),
      ],
    );

    expect(routes.bridge.map(({ ticket: row }) => row.id)).toEqual(['k1']);
    expect(routes.browser.map(({ ticket: row }) => row.id)).toEqual(['k2']);

    const path = buildOrderKotPrintPath('o1', routes.browser.map(({ ticket: row }) => row.id), 58);
    const url = new URL(path, 'https://autodine.example');
    expect(url.searchParams.get('scope')).toBe('order');
    expect(url.searchParams.getAll('ticket')).toEqual(['k2']);
    expect(url.searchParams.get('width')).toBe('58');
  });
});

describe('KotTicketPrintButton', () => {
  it('offers a reprint, not a first print, once a copy exists', () => {
    const html = renderToStaticMarkup(
      <KotTicketPrintButton ticket={ticket} printers={[]} live onPrinted={() => undefined} />,
    );

    expect(html).toContain('Reprint (2)');
    expect(html).not.toContain('Print KOT');
  });
});

import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { KotTicketPrintButton, resolvePrintCount } from './KotPrintButton';
import type { KotTicketSummary } from '@/lib/kot';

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

describe('resolvePrintCount', () => {
  it('takes the server count when a copy was printed elsewhere', () => {
    // The button mounted at 0, then the 15-second refresh delivered 2.
    expect(resolvePrintCount(0, 2)).toBe(2);
  });

  it('never drops back when the local count is ahead', () => {
    expect(resolvePrintCount(3, 2)).toBe(3);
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

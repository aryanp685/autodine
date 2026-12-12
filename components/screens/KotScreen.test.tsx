import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { KotScreen } from './KotScreen';
import type { KotScreenData } from '@/lib/db/kot';
import { KOT_RECENT_TICKET_LIMIT, type KotTicketSummary } from '@/lib/kot';

vi.mock('@/app/auth/actions', () => ({ signOutAction: async () => undefined }));

/**
 * The KOT board.
 *
 * The filters are the whole screen: a cook reads four numbers and taps one. So
 * the claims pinned here are that every chip counts what tapping it opens, that
 * the selected chips say they are selected to a screen reader too (`aria-pressed`
 * -- the visual state is a class), and that an empty or forbidden board explains
 * itself instead of looking like a quiet night.
 */

function ticket(
  over: Pick<KotTicketSummary, 'id' | 'stationKey'> & Partial<KotTicketSummary>,
): KotTicketSummary {
  const { id, stationKey, ...rest } = over;
  return {
    id,
    orderId: `o-${id}`,
    kotNumber: 1,
    splitSuffix: 'A',
    kotCode: `KOT-${id.toUpperCase()}`,
    stationKey,
    ticketType: 'new',
    orderCode: `ORD-${id.toUpperCase()}`,
    tableLabel: 'T1',
    orderChannel: 'dine-in',
    customerNote: null,
    printCount: 0,
    lastPrintedAt: null,
    lastPrinterName: null,
    autoPrintStatus: 'pending',
    autoPrintError: null,
    createdAt: '2026-12-08T12:00:00Z',
    createdAtLabel: '12:00',
    restaurantName: 'The Urban Table',
    items: [
      { id: `i-${id}`, name: 'Paneer Tikka', variant: null, addons: [], isVeg: true, qtyDelta: 1 },
    ],
    ...rest,
  };
}

function data(over: Partial<KotScreenData> = {}): KotScreenData {
  return {
    live: true,
    restaurantName: 'The Urban Table',
    timezone: 'Asia/Kolkata',
    serviceDate: '2026-12-08',
    printers: [],
    tickets: [
      ticket({ id: 'k1', stationKey: 'kitchen' }),
      ticket({ id: 'k2', stationKey: 'kitchen' }),
      ticket({
        id: 'k3',
        stationKey: 'kitchen',
        printCount: 1,
        lastPrinterName: 'Pass 80mm',
      }),
      ticket({ id: 't1', stationKey: 'tandoor' }),
      ticket({ id: 'b1', stationKey: 'bar', printCount: 2 }),
    ],
    ...over,
  };
}

function render(over: Partial<KotScreenData> = {}, day: 'today' | 'all' = 'today') {
  return renderToStaticMarkup(<KotScreen data={data(over)} day={day} />);
}

describe('KotScreen header', () => {
  it('says which day it is showing and how much is unprinted', () => {
    const html = render();

    expect(html).toContain('KOT · Today');
    expect(html).toContain('5 tickets');
    expect(html).toContain('3 unprinted');
  });

  it('marks the range it is on for a screen reader, not only with a class', () => {
    const today = render({}, 'today');
    const recent = render({}, 'all');

    expect(today).toMatch(/<a[^>]*aria-current="page"[^>]*>Today<\/a>/);
    expect(today).not.toMatch(/<a[^>]*aria-current="page"[^>]*>Recent<\/a>/);
    expect(recent).toMatch(/<a[^>]*aria-current="page"[^>]*>Recent<\/a>/);
  });

  it('admits there is no printer rather than implying slips print themselves', () => {
    expect(render()).toContain('no printer paired, so a slip opens the browser print sheet');
  });

  it('names the intentional Recent window when the bounded board is full', () => {
    const tickets = Array.from({ length: KOT_RECENT_TICKET_LIMIT }, (_, index) =>
      ticket({ id: `recent-${index}`, stationKey: 'kitchen' }),
    );
    const html = render({ tickets }, 'all');

    expect(html).toContain(`Showing the latest ${KOT_RECENT_TICKET_LIMIT} tickets`);
    expect(html).toContain('Older tickets stay with their order in Orders.');
  });
});

describe('KotScreen filters', () => {
  it('counts every chip, including Printed', () => {
    const html = render();

    expect(html).toContain('All stations (5)');
    expect(html).toContain('Kitchen (3)');
    expect(html).toContain('Tandoor (1)');
    expect(html).toContain('Any (5)');
    expect(html).toContain('Unprinted (3)');
    expect(html).toContain('Printed (2)');
  });

  it('tells a screen reader which station and print chips are selected', () => {
    const html = render();

    expect(html).toMatch(/aria-pressed="true"[^>]*>\s*All stations/);
    expect(html).toMatch(/aria-pressed="true"[^>]*>\s*Any/);
    expect(html).toMatch(/aria-pressed="false"[^>]*>\s*Unprinted/);
  });

  it('labels the two filter groups so "All" is never ambiguous', () => {
    const html = render();

    expect(html).toContain('aria-label="Filter by station"');
    expect(html).toContain('aria-label="Filter by print state"');
  });

  it('names the printer that took the last copy, for a screen reader', () => {
    expect(render()).toContain('last copy on Pass 80mm');
  });

  it('gives a refused slip its own chip and shows why it was refused', () => {
    const html = render({
      tickets: [
        ticket({ id: 'f1', stationKey: 'kitchen', autoPrintStatus: 'failed', autoPrintError: 'Paper out' }),
        ticket({ id: 'k1', stationKey: 'kitchen', printCount: 1 }),
      ],
    });

    expect(html).toContain('Failed (1)');
    expect(html).toContain('Paper out');
  });

  it('offers no Failed chip when nothing is stuck on a printer', () => {
    expect(render()).not.toContain('Failed (');
  });

  it('says a reprint failed instead of letting Printed stand for success', () => {
    const html = render({
      tickets: [
        ticket({
          id: 'p1',
          stationKey: 'kitchen',
          printCount: 1,
          autoPrintStatus: 'printed',
          autoPrintError: 'Bridge offline',
        }),
      ],
    });

    expect(html).toContain('Printed ×1');
    expect(html).toContain('Last copy failed');
    expect(html).not.toContain('Failed (');
  });
});

describe('KotScreen non-happy views', () => {
  it('explains a forbidden login instead of showing an empty board', () => {
    const html = render({ blocked: 'forbidden', tickets: [] });

    expect(html).toContain('Not available on this login');
    expect(html).toContain('href="/kitchen"');
    expect(html).not.toContain('No kitchen tickets yet today');
  });

  it('gives a quiet day a next step rather than a bare "No KOTs"', () => {
    const html = render({ tickets: [] });
    const recent = render({ tickets: [] }, 'all');

    expect(html).toContain('No kitchen tickets yet today');
    expect(html).toContain('Each new order opens one ticket per station');
    expect(recent).toContain(`No kitchen tickets in the last ${KOT_RECENT_TICKET_LIMIT}`);
    expect(recent).toContain('Older ones stay with their order in Orders.');
  });

  it('says the board is incomplete when the ticket query failed', () => {
    const html = render({ failed: true });

    expect(html).toContain('Could not read the tickets');
    expect(html).toContain('Try again');
  });

  it('does not claim failure on a healthy load', () => {
    expect(render()).not.toContain('Could not read the tickets');
  });

  it('does not claim there are no paired printers when the settings read failed', () => {
    const html = render({ printerUnavailable: true, printers: [] });

    expect(html).toContain('printer settings could not be read');
    expect(html).not.toContain('no printer paired');
  });
});

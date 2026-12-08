import { describe, expect, it } from 'vitest';
import { kotBoard, printedCopies } from './kot-board';
import type { KotItemLine, KotTicketSummary } from '@/lib/kot';

function line(name: string): KotItemLine {
  return { id: `i-${name}`, name, variant: null, addons: [], isVeg: true, qtyDelta: 1 };
}

function ticket(
  over: Pick<KotTicketSummary, 'id' | 'stationKey'> & Partial<KotTicketSummary>,
): KotTicketSummary {
  const { id, stationKey, ...rest } = over;
  return {
    id,
    orderId: `o-${id}`,
    kotNumber: 1,
    splitSuffix: 'A',
    kotCode: `KOT-${id}`,
    stationKey,
    ticketType: 'new',
    orderCode: `ORD-${id}`,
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
    items: [line('Paneer Tikka')],
    ...rest,
  };
}

const board = [
  ticket({ id: 'k1', stationKey: 'kitchen' }),
  ticket({ id: 'k2', stationKey: 'kitchen' }),
  ticket({ id: 'k3', stationKey: 'kitchen', printCount: 1, lastPrinterName: 'Pass 80mm' }),
  ticket({ id: 't1', stationKey: 'tandoor' }),
  ticket({ id: 'b1', stationKey: 'bar', printCount: 2 }),
];

describe('Kitchen tickets board filters', () => {
  it('counts each station by what tapping it shows under the print filter', () => {
    const view = kotBoard(board, { station: 'all', state: 'unprinted', query: '' });

    expect(view.allStations).toBe(3);
    expect(view.stationCounts.get('kitchen')).toBe(2);
    expect(view.stationCounts.get('tandoor')).toBe(1);
    expect(view.stationCounts.has('bar')).toBe(false);
  });

  it('counts the print states by what tapping them shows under the chosen station', () => {
    const view = kotBoard(board, { station: 'kitchen', state: 'all', query: '' });

    expect(view.unprinted).toBe(2);
    expect(view.printed).toBe(1);
    expect(view.allStates).toBe(3);
    expect(view.tickets.map((t) => t.id)).toEqual(['k1', 'k2', 'k3']);
  });

  it('keeps Any, Unprinted and Printed adding up to the same board', () => {
    const view = kotBoard(board, { station: 'all', state: 'all', query: '' });

    expect(view.unprinted + view.printed).toBe(view.allStates);
    expect(view.allStates).toBe(board.length);
    expect(view.allStations).toBe(board.length);
  });

  it('moves a ticket out of Unprinted the moment this screen prints it', () => {
    const before = kotBoard(board, { station: 'all', state: 'unprinted', query: '' });
    const after = kotBoard(board, { station: 'all', state: 'unprinted', query: '' }, { k1: 1 });

    expect(before.unprinted).toBe(3);
    expect(after.unprinted).toBe(2);
    expect(after.tickets.map((t) => t.id)).not.toContain('k1');
    expect(after.stationCounts.get('kitchen')).toBe(1);
  });

  it('searches the dish name, table, ticket and order code', () => {
    const byDish = kotBoard(board, { station: 'all', state: 'all', query: 'paneer' });
    const byTable = kotBoard(board, { station: 'all', state: 'all', query: 'T1' });
    const byCode = kotBoard(board, { station: 'all', state: 'all', query: 'kot-t1' });
    const byOrder = kotBoard(board, { station: 'all', state: 'all', query: 'ord-b1' });

    expect(byDish.tickets).toHaveLength(5);
    expect(byTable.tickets).toHaveLength(5);
    expect(byCode.tickets.map((t) => t.id)).toEqual(['t1']);
    expect(byOrder.tickets.map((t) => t.id)).toEqual(['b1']);
  });

  it('names the filters in force, so an empty board can explain itself', () => {
    const view = kotBoard(board, { station: 'bar', state: 'unprinted', query: ' naan ' });

    expect(view.tickets).toHaveLength(0);
    expect(view.activeFilters).toEqual(['Bar', 'unprinted', '“naan”']);
  });

  it('reports no filters when the whole board is showing', () => {
    expect(kotBoard(board, { station: 'all', state: 'all', query: '' }).activeFilters).toEqual([]);
  });
});

describe('printedCopies', () => {
  it('takes the larger of the local override and the loaded count', () => {
    const t = ticket({ id: 'x', stationKey: 'kitchen', printCount: 1 });

    expect(printedCopies(t)).toBe(1);
    expect(printedCopies(t, { x: 3 })).toBe(3);
    // A stale local count never lowers what the server already knows about.
    expect(printedCopies(t, {})).toBe(1);
  });
});

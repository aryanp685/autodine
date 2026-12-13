/**
 * What the floor board shows for a given filter and search.
 *
 * The board is a client component, so the rules live here as plain functions:
 * a screen with twelve tables and a search box is one place where "the count
 * says 3 but four cards show" is possible, and it is cheaper to pin that with
 * a unit test than to click through it in a browser.
 *
 * The three filters map to the same words the cards carry: "QR ready" is an
 * enabled table with a live code (not a claim that the restaurant is open),
 * "Needs attention" is every table that is not QR-ready, and "Switched off"
 * is a table someone closed.
 */
import type { TableStatus } from './db/tables-screen';

export type FloorFilterKey = 'all' | 'live' | 'attention' | 'off';

export function floorMatchesState(state: TableStatus, filter: FloorFilterKey): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'live':
      return state === 'active';
    case 'attention':
      return state !== 'active';
    case 'off':
      return state === 'disabled';
  }
}

/**
 * Matches a table's code or its seat label, case- and space-insensitively, so
 * "t1", "T1" and "4 seat" all find the card an owner means.
 */
export function floorMatchesQuery(code: string, label: string, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return `${code} ${label}`.toLowerCase().includes(needle);
}

export function floorCounts(
  states: ReadonlyArray<TableStatus>
): Record<FloorFilterKey, number> {
  return {
    all: states.length,
    live: states.filter((state) => state === 'active').length,
    attention: states.filter((state) => state !== 'active').length,
    off: states.filter((state) => state === 'disabled').length,
  };
}

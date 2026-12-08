import { kotStationLabel, type KotTicketSummary } from '@/lib/kot';

export type KotStateFilter = 'all' | 'unprinted' | 'printed';

export type KotBoardFilters = {
  /** `all` or a `kitchen_tickets.station_key`. */
  station: string;
  state: KotStateFilter;
  query: string;
};

export type KotBoard = {
  /** The tickets the board shows for these filters, newest first. */
  tickets: KotTicketSummary[];
  /** Station → how many tickets tapping that station would show. */
  stationCounts: Map<string, number>;
  /** What "All stations" would show. */
  allStations: number;
  /** How many tickets "Unprinted" / "Printed" would show, for the current station and search. */
  unprinted: number;
  printed: number;
  /** What "Any" would show, for the current station and search. */
  allStates: number;
  /** Human labels of the filters in force, for an empty state that has to explain itself. */
  activeFilters: string[];
};

/** Copies printed so far. A local override (just printed here) wins over the load. */
export function printedCopies(
  ticket: Pick<KotTicketSummary, 'id' | 'printCount'>,
  printCounts: Readonly<Record<string, number>> = {},
): number {
  return Math.max(printCounts[ticket.id] ?? 0, ticket.printCount);
}

function matchesQuery(ticket: KotTicketSummary, q: string): boolean {
  if (!q) return true;
  return (
    ticket.kotCode.toLowerCase().includes(q) ||
    ticket.orderCode.toLowerCase().includes(q) ||
    ticket.tableLabel.toLowerCase().includes(q) ||
    ticket.items.some((it) => it.name.toLowerCase().includes(q))
  );
}

/**
 * The KOT board, and every count on it.
 *
 * Each chip counts what TAPPING it yields, with the other facet left where the
 * reader put it. The chips used to count the whole day, so "Tandoor (1)" under
 * "Unprinted" could open an empty board, and "Printed" carried no count at all
 * beside "Unprinted (3)".
 */
export function kotBoard(
  tickets: readonly KotTicketSummary[],
  filters: KotBoardFilters,
  printCounts: Readonly<Record<string, number>> = {},
): KotBoard {
  const q = filters.query.trim().toLowerCase();
  const inState = (t: KotTicketSummary) => {
    if (filters.state === 'all') return true;
    const printed = printedCopies(t, printCounts) > 0;
    return filters.state === 'printed' ? printed : !printed;
  };
  const inStation = (t: KotTicketSummary) =>
    filters.station === 'all' || t.stationKey === filters.station;

  const shown = tickets.filter((t) => inStation(t) && inState(t) && matchesQuery(t, q));

  const stationCounts = new Map<string, number>();
  let allStations = 0;
  for (const t of tickets) {
    if (!inState(t) || !matchesQuery(t, q)) continue;
    allStations += 1;
    stationCounts.set(t.stationKey, (stationCounts.get(t.stationKey) ?? 0) + 1);
  }

  let unprinted = 0;
  let printed = 0;
  for (const t of tickets) {
    if (!inStation(t) || !matchesQuery(t, q)) continue;
    if (printedCopies(t, printCounts) === 0) unprinted += 1;
    else printed += 1;
  }

  const activeFilters: string[] = [];
  if (filters.station !== 'all') activeFilters.push(kotStationLabel(filters.station));
  if (filters.state !== 'all') activeFilters.push(filters.state);
  if (filters.query.trim()) activeFilters.push(`“${filters.query.trim()}”`);

  return {
    tickets: shown,
    stationCounts,
    allStations,
    unprinted,
    printed,
    allStates: unprinted + printed,
    activeFilters,
  };
}

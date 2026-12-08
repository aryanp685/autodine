import { kotStationLabel, type KotTicketSummary } from '@/lib/kot';

export type KotStateFilter = 'all' | 'unprinted' | 'failed' | 'printed';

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
  /** How many tickets "Unprinted" / "Failed" / "Printed" would show, for the current station and search. */
  unprinted: number;
  failed: number;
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

/** No copy exists and the last attempt was refused by the printer. */
export function printFailed(
  ticket: Pick<KotTicketSummary, 'id' | 'printCount' | 'autoPrintStatus'>,
  printCounts: Readonly<Record<string, number>> = {},
): boolean {
  return printedCopies(ticket, printCounts) === 0 && ticket.autoPrintStatus === 'failed';
}

/**
 * A copy went through earlier, but the most recent attempt failed.
 *
 * The ticket stays "printed" for the state counts — the station does hold a
 * copy — so without this the board would say a reprint worked when it did not.
 */
export function reprintFailed(
  ticket: Pick<KotTicketSummary, 'id' | 'printCount' | 'autoPrintError'>,
  printCounts: Readonly<Record<string, number>> = {},
): boolean {
  return printedCopies(ticket, printCounts) > 0 && Boolean(ticket.autoPrintError);
}

/** How long a slip with no copy yet has been waiting, for the board. */
export function kotWaitingLabel(createdAt: string, now: number): string | null {
  const then = new Date(createdAt).getTime();
  if (Number.isNaN(then) || !Number.isFinite(now)) return null;
  const mins = Math.floor((now - then) / 60_000);
  if (mins < 1) return 'waiting <1 min';
  if (mins < 60) return `waiting ${mins} min`;
  const hours = Math.floor(mins / 60);
  return hours === 1 ? 'waiting 1 h' : `waiting ${hours} h`;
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
    if (filters.state === 'failed') return printFailed(t, printCounts);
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
  let failed = 0;
  let printed = 0;
  for (const t of tickets) {
    if (!inStation(t) || !matchesQuery(t, q)) continue;
    if (printedCopies(t, printCounts) === 0) {
      unprinted += 1;
      if (printFailed(t, printCounts)) failed += 1;
    } else printed += 1;
  }

  const activeFilters: string[] = [];
  if (filters.station !== 'all') activeFilters.push(kotStationLabel(filters.station));
  if (filters.state !== 'all') activeFilters.push(filters.state === 'failed' ? 'failed prints' : filters.state);
  if (filters.query.trim()) activeFilters.push(`“${filters.query.trim()}”`);

  return {
    tickets: shown,
    stationCounts,
    allStations,
    unprinted,
    failed,
    printed,
    allStates: unprinted + printed,
    activeFilters,
  };
}

'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import type { OutletBar } from '@/lib/outlets';
import type { KotScreenData } from '@/lib/db/kot';
import {
  KOT_STATIONS,
  KOT_RECENT_TICKET_LIMIT,
  formatKotItemQty,
  kotChannelLabel,
  kotStationLabel,
  kotTypeLabel,
  type KotTicketType,
} from '@/lib/kot';
import { SignInPrompt } from '@/components/SignInPrompt';
import { VegMark } from '@/components/ui';
import { KotTicketPrintButton } from '@/components/kot/KotPrintButton';
import {
  kotBoard,
  kotWaitingLabel,
  printFailed,
  printedCopies,
  reprintFailed,
  type KotStateFilter,
} from '@/lib/kot-board';
import {
  Empty,
  Notice,
  OwnerPage,
  PageHead,
  Tag,
  btn,
  chipClass,
  inputClass,
} from '@/components/owner/chrome';

type StateFilter = KotStateFilter;

function typeTone(type: KotTicketType): 'live' | 'due' | 'neutral' {
  if (type === 'void' || type === 'modified') return 'due';
  if (type === 'addon') return 'live';
  return 'neutral';
}

export function KotScreen({
  data,
  outlet,
  day = 'today',
}: {
  data: KotScreenData;
  outlet?: OutletBar | null;
  day?: 'today' | 'all';
}) {
  const [station, setStation] = useState<string>('all');
  const [stateFilter, setStateFilter] = useState<StateFilter>('all');
  const [query, setQuery] = useState('');
  const [printCounts, setPrintCounts] = useState<Record<string, number>>({});

  /*
   * "Waiting 12 min" is read off the clock, so it is only rendered once the
   * screen is mounted on the device that shows it -- a server-rendered minute
   * count would disagree with the client's and break hydration.
   */
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  /*
   * Every count on this screen describes the set you get by TAPPING it, with
   * the other facet held where it already is. It used to be the other way --
   * the chips counted the whole day, so "Tandoor (1)" under "Unprinted" could
   * open an empty board, and "Printed" carried no count at all next to
   * "Unprinted (3)".
   */
  const view = useMemo(
    () => kotBoard(data.tickets, { station, state: stateFilter, query }, printCounts),
    [data.tickets, station, stateFilter, query, printCounts],
  );

  /* The day as a whole, for the header line -- never the filtered slice, or
     the number would change under the reader as they narrow the board. */
  const dayUnprinted = useMemo(
    () => data.tickets.filter((t) => printedCopies(t, printCounts) === 0).length,
    [data.tickets, printCounts],
  );

  if (data.blocked === 'signed-out' || data.blocked === 'no-membership') {
    return (
      <OwnerPage active="kot" outlet={outlet} wide>
        <SignInPrompt reason={data.blocked} screen="KOT" />
      </OwnerPage>
    );
  }

  if (data.blocked === 'forbidden') {
    return (
      <OwnerPage active="kot" outlet={outlet} wide>
        <PageHead kicker="KOT" title="Kitchen tickets" />
        <Notice
          tone="plain"
          label="Not available on this login"
          action={
            <Link href="/kitchen" className={btn('quiet', 'sm')}>
              Open the kitchen board
            </Link>
          }
        >
          Kitchen tickets are for owners, managers and counter staff. Cooks work from the
          screen-first kitchen board, which announces each ticket out loud.
        </Notice>
      </OwnerPage>
    );
  }

  const ticketCount = data.tickets.length;
  const printerLine = data.printerUnavailable
    ? 'printer settings could not be read; use browser print until they are available'
    : data.printers.length === 0
      ? 'no printer paired, so a slip opens the browser print sheet'
      : `${data.printers.length} printer${data.printers.length === 1 ? '' : 's'} paired`;

  const activeFilters = view.activeFilters;
  const filtersActive = activeFilters.length > 0;

  return (
    <OwnerPage active="kot" outlet={outlet} wide>
      <PageHead
        kicker={`KOT · ${day === 'today' ? 'Today' : 'Recent'}`}
        title="Kitchen tickets"
        meta={
          ticketCount === 0
            ? `No tickets ${day === 'today' ? 'on today’s pass' : `in the last ${KOT_RECENT_TICKET_LIMIT}`} · ${printerLine}.`
            : day === 'all' && ticketCount === KOT_RECENT_TICKET_LIMIT
              ? `Showing the latest ${KOT_RECENT_TICKET_LIMIT} tickets · ${
                  dayUnprinted === 0 ? 'all printed' : `${dayUnprinted} unprinted`
                } · ${printerLine}. Older tickets stay with their order in Orders.`
              : `${ticketCount} ticket${ticketCount === 1 ? '' : 's'} · ${
                  dayUnprinted === 0 ? 'all printed' : `${dayUnprinted} unprinted`
                } · ${printerLine}.`
        }
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            <Link
              href="/dashboard/kot"
              aria-current={day === 'today' ? 'page' : undefined}
              className={chipClass(day === 'today')}
            >
              Today
            </Link>
            <Link
              href="/dashboard/kot?day=all"
              aria-current={day === 'all' ? 'page' : undefined}
              className={chipClass(day === 'all')}
            >
              Recent
            </Link>
            <Link href="/dashboard/settings#settings-printers" className={btn('quiet', 'sm')}>
              Printers
            </Link>
          </div>
        }
      />

      {data.failed ? (
        <Notice
          tone="due"
          label="Could not read the tickets"
          action={
            <button type="button" onClick={() => window.location.reload()} className={btn('quiet', 'sm')}>
              Try again
            </button>
          }
        >
          The board below may be incomplete. Reload before you trust it — a slip that was
          printed elsewhere still counts as printed.
        </Notice>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div role="group" aria-label="Filter by station" className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setStation('all')}
            aria-pressed={station === 'all'}
            className={chipClass(station === 'all')}
          >
            All stations ({view.allStations})
          </button>
          {KOT_STATIONS.map((s) => {
            const c = view.stationCounts.get(s.key) ?? 0;
            if (c === 0 && station !== s.key) return null;
            return (
              <button
                key={s.key}
                type="button"
                onClick={() => setStation(s.key)}
                aria-pressed={station === s.key}
                className={chipClass(station === s.key)}
              >
                {s.label} ({c})
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div role="group" aria-label="Filter by print state" className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setStateFilter('all')}
              aria-pressed={stateFilter === 'all'}
              className={chipClass(stateFilter === 'all')}
            >
              Any ({view.allStates})
            </button>
            <button
              type="button"
              onClick={() => setStateFilter('unprinted')}
              aria-pressed={stateFilter === 'unprinted'}
              className={chipClass(stateFilter === 'unprinted')}
            >
              Unprinted ({view.unprinted})
            </button>
            {/* Only worth a chip while something is stuck on a printer, and it
                stays while selected so the filter can always be tapped off. */}
            {view.failed > 0 || stateFilter === 'failed' ? (
              <button
                type="button"
                onClick={() => setStateFilter('failed')}
                aria-pressed={stateFilter === 'failed'}
                className={chipClass(stateFilter === 'failed')}
              >
                Failed ({view.failed})
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setStateFilter('printed')}
              aria-pressed={stateFilter === 'printed'}
              className={chipClass(stateFilter === 'printed')}
            >
              Printed ({view.printed})
            </button>
          </div>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search KOT, order, table, dish…"
            aria-label="Search kitchen tickets by ticket code, order, table or dish"
            className={`${inputClass} w-48! py-1.5! text-[12.5px]!`}
          />
        </div>
      </div>

      {view.tickets.length === 0 ? (
        <div className="mt-4">
          <Empty>
            {ticketCount === 0 ? (
              day === 'today' ? (
                <>
                  No kitchen tickets yet today. Each new order opens one ticket per station,
                  and it lands here with a slip you can print.
                </>
              ) : (
                <>
                  No kitchen tickets in the last {KOT_RECENT_TICKET_LIMIT}. Older ones stay with their order in Orders.
                </>
              )
            ) : (
              <>
                No tickets match {activeFilters.join(' · ')}. {ticketCount} ticket
                {ticketCount === 1 ? ' is' : 's are'} on the board.
              </>
            )}
          </Empty>
          {ticketCount > 0 && filtersActive ? (
            <div className="mt-3 flex justify-center">
              <button
                type="button"
                onClick={() => {
                  setStation('all');
                  setStateFilter('all');
                  setQuery('');
                }}
                className={btn('quiet', 'sm')}
              >
                Clear filters
              </button>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {view.tickets.map((ticket) => {
            const printed = printedCopies(ticket, printCounts);
            const waiting =
              printed === 0 && now !== null ? kotWaitingLabel(ticket.createdAt, now) : null;
            const channel = kotChannelLabel(ticket.orderChannel);
            const codeId = `kot-code-${ticket.id}`;

            return (
              <article
                key={ticket.id}
                aria-labelledby={codeId}
                className="min-w-0 flex flex-col justify-between [overflow-wrap:anywhere] rounded-[var(--p-r-card)] border border-hair bg-paper p-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        id={codeId}
                        className="font-mono text-[13.5px] font-semibold text-gink tabular-nums"
                      >
                        {ticket.kotCode}
                      </span>
                      <Tag tone={typeTone(ticket.ticketType)}>
                        {kotTypeLabel(ticket.ticketType)}
                      </Tag>
                      <Tag tone="neutral">{kotStationLabel(ticket.stationKey)}</Tag>
                    </div>
                    <span className="shrink-0 text-[11.5px] text-gink-46 tabular-nums">
                      {ticket.createdAtLabel}
                    </span>
                  </div>

                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[12.5px] text-gink-64">
                    <span className="font-medium text-gink">{ticket.tableLabel}</span>
                    {channel !== ticket.tableLabel ? <span>· {channel}</span> : null}
                    <span>·</span>
                    <Link
                      href={`/bill/${encodeURIComponent(ticket.orderId)}`}
                      className="underline decoration-hair-strong underline-offset-2 hover:text-gink"
                    >
                      {ticket.orderCode}
                    </Link>
                  </div>

                  <ul className="m-0 mt-3 flex list-none flex-col gap-1.5 border-t border-hair pt-2.5 p-0">
                    {ticket.items.map((item) => {
                      const removed =
                        ticket.ticketType === 'void' ||
                        (ticket.ticketType === 'modified' && item.qtyDelta < 0);
                      const mods = [item.variant, ...item.addons].filter(Boolean).join(', ');

                      return (
                        <li key={item.id} className="text-[13px]">
                          <div className="flex items-center gap-1.5">
                            <span className="w-8 shrink-0 font-mono text-[12.5px] font-semibold text-gink tabular-nums">
                              {formatKotItemQty(item.qtyDelta, ticket.ticketType)}
                            </span>
                            {item.isVeg != null ? <VegMark veg={item.isVeg} /> : null}
                            <span
                              className={`min-w-0 font-medium ${removed ? 'text-gink-46 line-through' : 'text-gink'}`}
                            >
                              {item.name}
                            </span>
                            {ticket.ticketType === 'modified' && item.qtyDelta < 0 ? (
                              <span className="text-[10.5px] font-semibold text-[var(--p-alert)]">
                                REMOVE
                              </span>
                            ) : null}
                          </div>
                          {mods ? (
                            <div className="pl-9 text-[11.5px] text-gink-46">{mods}</div>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>

                  {ticket.customerNote ? (
                    <div className="mt-2.5 rounded-[var(--p-r-control)] bg-paper-deep px-2.5 py-1.5 text-[12.5px] text-gink">
                      {ticket.customerNote}
                    </div>
                  ) : null}
                </div>

                <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-hair pt-3">
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    {printed > 0 ? (
                      <>
                        <Tag tone="live">
                          Printed ×{printed}
                          {ticket.lastPrinterName ? (
                            <span className="sr-only"> — last copy on {ticket.lastPrinterName}</span>
                          ) : null}
                        </Tag>
                        {reprintFailed(ticket, printCounts) ? (
                          <Tag tone="failed">Last copy failed</Tag>
                        ) : null}
                      </>
                    ) : printFailed(ticket, printCounts) ? (
                      <>
                        <Tag tone="failed">Failed</Tag>
                        {ticket.autoPrintError ? (
                          <span
                            className="max-w-[16rem] truncate text-[11.5px] text-[var(--p-alert)]"
                            title={ticket.autoPrintError}
                          >
                            {ticket.autoPrintError}
                          </span>
                        ) : null}
                      </>
                    ) : (
                      <>
                        <Tag tone="due">Unprinted</Tag>
                        {waiting ? (
                          <span className="text-[11.5px] text-gink-46 tabular-nums">{waiting}</span>
                        ) : null}
                      </>
                    )}
                  </div>

                  <div className="flex min-w-0 max-w-full flex-wrap items-start gap-1.5 has-[[role=alert]]:w-full">
                    <Link
                      href={`/kot/${encodeURIComponent(ticket.id)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={btn('quiet', 'sm')}
                    >
                      Slip
                    </Link>
                    <KotTicketPrintButton
                      ticket={{ ...ticket, printCount: printed }}
                      printers={data.printers}
                      live={data.live}
                      printerUnavailable={data.printerUnavailable}
                      onPrinted={(id, next) =>
                        setPrintCounts((prev) => ({ ...prev, [id]: next }))
                      }
                    />
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </OwnerPage>
  );
}

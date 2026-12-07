'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import type { OutletBar } from '@/lib/outlets';
import type { KotScreenData } from '@/lib/db/kot';
import {
  KOT_STATIONS,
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
  Empty,
  OwnerPage,
  PageHead,
  Tag,
  btn,
  chipClass,
  inputClass,
} from '@/components/owner/chrome';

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
  const [stateFilter, setStateFilter] = useState<'all' | 'unprinted' | 'printed'>('all');
  const [query, setQuery] = useState('');
  const [printCounts, setPrintCounts] = useState<Record<string, number>>({});

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.tickets.filter((t) => {
      if (station !== 'all' && t.stationKey !== station) return false;
      const count = printCounts[t.id] ?? t.printCount;
      if (stateFilter === 'unprinted' && count > 0) return false;
      if (stateFilter === 'printed' && count === 0) return false;
      if (!q) return true;
      return (
        t.kotCode.toLowerCase().includes(q) ||
        t.orderCode.toLowerCase().includes(q) ||
        t.tableLabel.toLowerCase().includes(q) ||
        t.items.some((it) => it.name.toLowerCase().includes(q))
      );
    });
  }, [data.tickets, station, stateFilter, query, printCounts]);

  const unprintedCount = useMemo(
    () => data.tickets.filter((t) => (printCounts[t.id] ?? t.printCount) === 0).length,
    [data.tickets, printCounts],
  );

  const stationCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of data.tickets) {
      map.set(t.stationKey, (map.get(t.stationKey) ?? 0) + 1);
    }
    return map;
  }, [data.tickets]);

  if (data.blocked === 'signed-out' || data.blocked === 'no-membership') {
    return (
      <OwnerPage active="kot" outlet={outlet} wide>
        <SignInPrompt reason={data.blocked} screen="KOT" />
      </OwnerPage>
    );
  }

  return (
    <OwnerPage active="kot" outlet={outlet} wide>
      <PageHead
        title="KOT"
        actions={
          <div className="flex items-center gap-2">
            <Link
              href="/dashboard/kot"
              className={btn(day === 'today' ? 'ghost' : 'quiet', 'sm')}
            >
              Today
            </Link>
            <Link
              href="/dashboard/kot?day=all"
              className={btn(day === 'all' ? 'ghost' : 'quiet', 'sm')}
            >
              Recent
            </Link>
            <Link href="/dashboard/settings#settings-printers" className={btn('quiet', 'sm')}>
              Printers
            </Link>
          </div>
        }
      />

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setStation('all')}
            className={chipClass(station === 'all')}
          >
            All ({data.tickets.length})
          </button>
          {KOT_STATIONS.map((s) => {
            const c = stationCounts.get(s.key) ?? 0;
            return (
              <button
                key={s.key}
                type="button"
                onClick={() => setStation(s.key)}
                className={chipClass(station === s.key)}
              >
                {s.label}
                {c > 0 ? ` (${c})` : ''}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setStateFilter('all')}
            className={chipClass(stateFilter === 'all')}
          >
            All
          </button>
          <button
            type="button"
            onClick={() => setStateFilter('unprinted')}
            className={chipClass(stateFilter === 'unprinted')}
          >
            Unprinted ({unprintedCount})
          </button>
          <button
            type="button"
            onClick={() => setStateFilter('printed')}
            className={chipClass(stateFilter === 'printed')}
          >
            Printed
          </button>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search KOT, order, table…"
            aria-label="Search KOT"
            className={`${inputClass} w-48! py-1.5! text-[12.5px]!`}
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="mt-5 rounded-[var(--p-r-card)] border border-hair bg-paper px-5 py-8">
          <Empty>No KOTs.</Empty>
        </div>
      ) : (
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((ticket) => {
            const count = printCounts[ticket.id] ?? ticket.printCount;
            const channel = kotChannelLabel(ticket.orderChannel);

            return (
              <article
                key={ticket.id}
                className="flex flex-col justify-between rounded-[var(--p-r-card)] border border-hair bg-paper p-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-[13.5px] font-semibold text-gink tabular-nums">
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
                            <span className={`min-w-0 font-medium ${removed ? 'text-gink-46 line-through' : 'text-gink'}`}>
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

                <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-hair pt-3">
                  {count > 0 ? (
                    <Tag tone="live">Printed ×{count}</Tag>
                  ) : ticket.autoPrintStatus === 'failed' ? (
                    <Tag tone="due">Failed</Tag>
                  ) : (
                    <Tag tone="due">Unprinted</Tag>
                  )}

                  <div className="flex items-center gap-1.5">
                    <Link
                      href={`/kot/${encodeURIComponent(ticket.id)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={btn('quiet', 'sm')}
                    >
                      Slip
                    </Link>
                    <KotTicketPrintButton
                      ticket={{ ...ticket, printCount: count }}
                      printers={data.printers}
                      live={data.live}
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

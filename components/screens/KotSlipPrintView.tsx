'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { btn } from '@/components/owner/chrome';
import {
  formatKotItemQty,
  kotChannelLabel,
  kotStationLabel,
  kotTypeBanner,
  KOT_SLIP_WIDTHS,
  type KotSlipWidth,
  type KotTicketSummary,
} from '@/lib/kot';
import { recordKotPrintAction } from '@/app/(staff)/dashboard/kot/actions';

const SHEET_WIDTH_CLASS: Record<KotSlipWidth, string> = {
  58: 'w-[58mm] max-w-[228px]',
  80: 'w-[80mm] max-w-[312px]',
};

export function KotSlipPrintView({
  tickets,
  initialWidth = 80,
  autoPrint = false,
  live = true,
}: {
  tickets: KotTicketSummary[];
  initialWidth?: KotSlipWidth;
  autoPrint?: boolean;
  live?: boolean;
}) {
  const [widthMm, setWidthMm] = useState<KotSlipWidth>(initialWidth);
  const [counts, setCounts] = useState<Record<string, number>>(() =>
    Object.fromEntries(tickets.map((t) => [t.id, t.printCount])),
  );
  const autoRanRef = useRef(false);

  async function triggerPrint() {
    window.print();
    if (!live) return;
    for (const t of tickets) {
      const res = await recordKotPrintAction({
        ticketId: t.id,
        channel: 'browser',
        ok: true,
        printerName: `Browser ${widthMm}mm`,
      }).catch(() => null);
      if (res?.ok) {
        setCounts((prev) => ({ ...prev, [t.id]: res.printCount }));
      }
    }
  }

  useEffect(() => {
    if (!autoPrint || autoRanRef.current || tickets.length === 0) return;
    autoRanRef.current = true;
    const timer = setTimeout(() => {
      void triggerPrint();
    }, 250);
    return () => clearTimeout(timer);
  }, [autoPrint]);

  if (tickets.length === 0) {
    return (
      <div data-surface="owner" className="min-h-dvh bg-paper-deep p-6 text-gink">
        <div className="mx-auto max-w-md rounded-[var(--p-r-card)] border border-hair bg-paper p-5 text-center">
          <p className="m-0 text-[13.5px] font-medium">KOT not found</p>
          <div className="mt-4">
            <Link href="/dashboard/kot" className={btn('ghost', 'sm')}>
              Back to KOT
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const sheetWidthClass = SHEET_WIDTH_CLASS[widthMm];

  return (
    <div data-surface="owner" className="min-h-dvh bg-paper-deep text-gink antialiased print:min-h-0 print:bg-white">
      <div className="sticky top-0 z-10 border-b border-hair bg-paper print:hidden">
        <div className="mx-auto flex max-w-xl flex-wrap items-center justify-between gap-2 px-4 py-2.5">
          <Link href="/dashboard/kot" className={btn('quiet', 'sm')}>
            ← KOT
          </Link>
          <div className="flex items-center gap-1.5">
            {KOT_SLIP_WIDTHS.map((width) => (
              <button
                key={width}
                type="button"
                onClick={() => setWidthMm(width)}
                className={btn(widthMm === width ? 'ghost' : 'quiet', 'sm')}
              >
                {width}mm
              </button>
            ))}
            <button
              type="button"
              onClick={() => void triggerPrint()}
              className={btn('primary', 'sm')}
            >
              Print
            </button>
          </div>
        </div>
      </div>

      <div className="flex flex-col items-center gap-6 px-4 py-6 print:block print:p-0">
        {tickets.map((ticket, index) => {
          const priorCount = counts[ticket.id] ?? ticket.printCount;
          const nextCopy = priorCount + 1;
          const isReprint = priorCount > 0;
          const channel = kotChannelLabel(ticket.orderChannel);

          return (
            <article
              key={ticket.id}
              data-kot-slip={ticket.kotCode}
              className={`${sheetWidthClass} border border-hair bg-white px-3 py-3.5 font-mono text-[12.5px] leading-[1.35] text-black shadow-[var(--p-shadow-1)] print:mx-0 print:w-full print:max-w-none print:border-0 print:px-1.5 print:py-2 print:shadow-none ${index < tickets.length - 1 ? 'break-after-page' : ''}`}
            >
              {isReprint ? (
                <div className="mb-1 border-b border-dashed border-black pb-1 text-center text-[11.5px] font-bold tracking-[0.06em] uppercase">
                  *** REPRINT #{nextCopy} ***
                </div>
              ) : null}

              <header className="border-b-2 border-black pb-2 text-center">
                <div className="text-[15px] font-extrabold tracking-[0.06em] uppercase">
                  {kotTypeBanner(ticket.ticketType)}
                </div>
                <div className="mt-0.5 text-[12.5px] font-bold tracking-[0.08em] uppercase">
                  [{kotStationLabel(ticket.stationKey)}]
                </div>
              </header>

              <div className="border-b border-dashed border-black py-1.5 text-[11.5px]">
                <div className="flex justify-between gap-2 font-bold">
                  <span>{ticket.kotCode}</span>
                  <span>Ord: {ticket.orderCode}</span>
                </div>
                <div className="mt-0.5 flex justify-between gap-2">
                  <span className="font-semibold">
                    {channel !== ticket.tableLabel
                      ? `${ticket.tableLabel} (${channel})`
                      : ticket.tableLabel}
                  </span>
                  <span>{ticket.createdAtLabel}</span>
                </div>
              </div>

              <ul className="m-0 list-none divide-y divide-dotted divide-black/40 border-b border-dashed border-black p-0 py-1.5">
                {ticket.items.map((item) => {
                  const isRemoved =
                    ticket.ticketType === 'void' ||
                    (ticket.ticketType === 'modified' && item.qtyDelta < 0);
                  const mods = [item.variant, ...item.addons].filter(Boolean).join(', ');
                  const vegMark =
                    item.isVeg === true ? '[V]' : item.isVeg === false ? '[NV]' : '';

                  return (
                    <li key={item.id} className="py-1">
                      <div className="flex items-baseline gap-1.5 font-bold">
                        <span className="shrink-0 text-[13px] tabular-nums">
                          {formatKotItemQty(item.qtyDelta, ticket.ticketType)}
                        </span>
                        <span className={isRemoved ? 'line-through' : ''}>
                          {item.name}
                        </span>
                        {vegMark ? <span className="text-[10px] font-semibold">{vegMark}</span> : null}
                        {ticket.ticketType === 'modified' && item.qtyDelta < 0 ? (
                          <span className="text-[10px] font-bold uppercase">(REMOVE)</span>
                        ) : null}
                      </div>
                      {mods ? (
                        <div className="pl-6 text-[10.5px]">({mods})</div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>

              {ticket.customerNote ? (
                <div className="border-b border-dashed border-black py-1.5 text-[11.5px] font-bold">
                  NOTE: {ticket.customerNote}
                </div>
              ) : null}

              <footer className="pt-1.5 text-center text-[10px] tracking-[0.04em] uppercase">
                {ticket.restaurantName}
              </footer>
            </article>
          );
        })}
      </div>
    </div>
  );
}

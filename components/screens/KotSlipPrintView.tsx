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
  58: 'w-[58mm] max-w-[228px] print:w-[58mm] print:max-w-[58mm]',
  80: 'w-[80mm] max-w-[312px] print:w-[80mm] print:max-w-[80mm]',
};

export function KotSlipPrintView({
  tickets,
  initialWidth = 80,
  autoPrint = false,
  live = true,
  failed = false,
  ticketWidths = {},
  usePrinterWidths = false,
  printerSettingsUnavailable = false,
}: {
  tickets: KotTicketSummary[];
  initialWidth?: KotSlipWidth;
  autoPrint?: boolean;
  live?: boolean;
  failed?: boolean;
  ticketWidths?: Readonly<Record<string, KotSlipWidth>>;
  usePrinterWidths?: boolean;
  printerSettingsUnavailable?: boolean;
}) {
  const [widthMm, setWidthMm] = useState<KotSlipWidth>(initialWidth);
  const [widthSelected, setWidthSelected] = useState(!printerSettingsUnavailable);
  const [followPrinterWidths, setFollowPrinterWidths] = useState(usePrinterWidths);
  const widthForTicket = (ticketId: string): KotSlipWidth =>
    followPrinterWidths ? ticketWidths[ticketId] ?? widthMm : widthMm;
  const [counts, setCounts] = useState<Record<string, number>>(() =>
    Object.fromEntries(tickets.map((t) => [t.id, t.printCount])),
  );
  const [printCheck, setPrintCheck] = useState<'idle' | 'awaiting' | 'saving' | 'review'>('idle');
  const [printMessage, setPrintMessage] = useState<string | null>(null);
  const autoRanRef = useRef(false);

  function triggerPrint() {
    if (printCheck !== 'idle') return;
    setPrintMessage(null);
    window.print();
    // window.print() does not report whether the dialog was canceled. Ask the
    // person at the printer before writing a success record to the KOT ledger.
    setPrintCheck('awaiting');
  }

  async function confirmPrinted() {
    if (printCheck !== 'awaiting') return;
    if (!live) {
      setPrintCheck('idle');
      setPrintMessage('Demo slips are not recorded in the live KOT print audit.');
      return;
    }

    setPrintCheck('saving');
    const results = await Promise.all(
      tickets.map(async (ticket) => {
        try {
          return {
            ticket,
            result: await recordKotPrintAction({
              ticketId: ticket.id,
              channel: 'browser',
              ok: true,
              printerName: `Browser ${widthForTicket(ticket.id)}mm`,
            }),
          };
        } catch {
          return { ticket, result: null };
        }
      }),
    );
    const recorded = results.flatMap((entry) =>
      entry.result?.ok ? [{ ticket: entry.ticket, result: entry.result }] : [],
    );
    setCounts((prev) => ({
      ...prev,
      ...Object.fromEntries(recorded.map(({ ticket, result }) => [ticket.id, result.printCount])),
    }));

    if (recorded.length === tickets.length) {
      setPrintCheck('idle');
      setPrintMessage(`Print confirmed for ${recorded.length} slip${recorded.length === 1 ? '' : 's'}.`);
    } else {
      setPrintCheck('review');
      setPrintMessage(
        'Some print confirmations could not be saved. Check the KOT board before printing these slips again.',
      );
    }
  }

  function cancelPrintConfirmation() {
    setPrintCheck('idle');
    setPrintMessage('No print was recorded. Reopen the print dialog if you still need the slip.');
  }

  useEffect(() => {
    if (!autoPrint || printerSettingsUnavailable || autoRanRef.current || tickets.length === 0) return;
    autoRanRef.current = true;
    const timer = setTimeout(() => {
      triggerPrint();
    }, 250);
    return () => clearTimeout(timer);
  }, [autoPrint]);

  if (tickets.length === 0) {
    return (
      <div data-surface="owner" className="min-h-dvh bg-paper-deep p-6 text-gink">
        <div className="mx-auto max-w-md rounded-[var(--p-r-card)] border border-hair bg-paper p-5 text-center">
          <p className="m-0 text-[13.5px] font-medium">
            {failed ? 'Could not load this KOT' : 'KOT not found'}
          </p>
          {failed ? (
            <p className="mx-auto mt-2 max-w-sm text-[12.5px] leading-[1.5] text-gink-64">
              Ticket lines could not be verified, so no slip was printed. Check the connection and try again.
            </p>
          ) : null}
          <div className="mt-4 flex justify-center gap-2">
            {failed ? (
              <button type="button" onClick={() => window.location.reload()} className={btn('primary', 'sm')}>
                Try again
              </button>
            ) : null}
            <Link href="/dashboard/kot" className={btn(failed ? 'quiet' : 'ghost', 'sm')}>
              Back to KOT
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div data-surface="owner" className="min-h-dvh bg-paper-deep text-gink antialiased print:min-h-0 print:bg-white">
      <div className="sticky top-0 z-10 border-b border-hair bg-paper print:hidden">
        <div className="mx-auto flex max-w-xl flex-wrap items-center justify-between gap-2 px-4 py-2.5">
          <Link href="/dashboard/kot" className={btn('quiet', 'sm')}>
            ← KOT
          </Link>
          <div className="flex items-center gap-1.5">
            {Object.keys(ticketWidths).length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setFollowPrinterWidths(true);
                  setWidthSelected(true);
                }}
                className={btn(followPrinterWidths ? 'ghost' : 'quiet', 'sm')}
              >
                Printer sizes
              </button>
            ) : null}
            {printerSettingsUnavailable ? (
              <span className="hidden text-[11.5px] text-[var(--p-alert)] sm:inline">Choose size · not auto-recorded</span>
            ) : null}
            {KOT_SLIP_WIDTHS.map((width) => (
              <button
                key={width}
                type="button"
                onClick={() => {
                  setFollowPrinterWidths(false);
                  setWidthMm(width);
                  setWidthSelected(true);
                }}
                aria-pressed={!followPrinterWidths && widthMm === width}
                className={btn(!followPrinterWidths && widthMm === width ? 'ghost' : 'quiet', 'sm')}
              >
                {width}mm
              </button>
            ))}
            <button
              type="button"
              onClick={triggerPrint}
              disabled={printCheck !== 'idle' || !widthSelected}
              className={btn('primary', 'sm')}
            >
              Print
            </button>
          </div>
        </div>
        {printCheck !== 'idle' || printMessage ? (
          <div role="status" aria-live="polite" className="mx-auto max-w-xl px-4 pb-3 text-[12.5px] leading-[1.45] text-gink-64 print:hidden">
            <p className="m-0">
              {printCheck === 'awaiting'
                ? 'The browser cannot tell whether you printed or canceled. Did these slips print?'
                : printCheck === 'saving'
                  ? 'Saving your print confirmation…'
                  : printCheck === 'review'
                    ? printMessage
                    : printMessage}
            </p>
            {printCheck === 'awaiting' ? (
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" onClick={() => void confirmPrinted()} className={btn('primary', 'sm')}>
                  Yes, mark printed
                </button>
                <button type="button" onClick={cancelPrintConfirmation} className={btn('quiet', 'sm')}>
                  No, I canceled
                </button>
              </div>
            ) : printCheck === 'review' ? (
              <div className="mt-2">
                <Link href="/dashboard/kot" className={btn('quiet', 'sm')}>
                  Check KOT board
                </Link>
              </div>
            ) : null}
          </div>
        ) : null}
        {printerSettingsUnavailable ? (
          <p role="alert" className="mx-auto max-w-xl px-4 pb-3 text-[12.5px] leading-[1.45] text-[var(--p-alert)] print:hidden">
            Saved printer settings could not be read. Select 58 mm or 80 mm before printing; automatic printing is paused, and the page will ask you to confirm the result.
          </p>
        ) : null}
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
              className={`${SHEET_WIDTH_CLASS[widthForTicket(ticket.id)]} border border-hair bg-white px-3 py-3.5 font-mono text-[12.5px] leading-[1.35] text-black shadow-[var(--p-shadow-1)] print:mx-0 print:border-0 print:px-1.5 print:py-2 print:shadow-none ${index < tickets.length - 1 ? 'break-after-page' : ''}`}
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

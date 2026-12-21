'use client';

import Link from 'next/link';
import { useState } from 'react';
import { btn } from '@/components/owner/chrome';
import type { PrinterSummary } from '@/lib/db/printers';
import { pickKotPrinter, type KotTicketSummary } from '@/lib/kot';
import {
  buildThermalKotJob,
  getConfiguredPrintBridgeUrl,
  sendKotToLocalPrintBridge,
} from '@/lib/print-bridge';
import {
  getOrderKotsForPrintAction,
  recordKotPrintAction,
} from '@/app/(staff)/dashboard/kot/actions';

function toPrinterTarget(printer: PrinterSummary | null) {
  if (!printer) return undefined;
  return {
    printerId: printer.id,
    printerName: printer.name,
    connectionType: printer.connectionType,
    bridgePrinterName: printer.bridgePrinterName,
    networkHost: printer.networkHost,
    networkPort: printer.networkPort,
  };
}

function openBrowserKot(path: string): boolean {
  const popup = window.open(path, '_blank');
  if (popup) popup.opener = null;
  return Boolean(popup);
}

function reserveBrowserKotWindow(): Window | null {
  const popup = window.open('about:blank', '_blank');
  if (popup) popup.opener = null;
  return popup;
}

const feedbackClass = 'flex w-full min-w-0 max-w-full flex-col items-start gap-2 rounded-xl border border-hair bg-paper-deep p-2.5 [overflow-wrap:anywhere]';

export type KotPrintRoute = { ticket: KotTicketSummary; printer: PrinterSummary | null };

/** Keep browser/OS jobs out of a bridge batch so a fallback cannot reprint bridge copies. */
export function splitKotPrintBatch(
  tickets: readonly KotTicketSummary[],
  printers: readonly PrinterSummary[],
): { browser: KotPrintRoute[]; bridge: KotPrintRoute[] } {
  const browser: KotPrintRoute[] = [];
  const bridge: KotPrintRoute[] = [];
  for (const ticket of tickets) {
    const route = { ticket, printer: pickKotPrinter(printers, ticket.stationKey) };
    (!route.printer || route.printer.connectionType === 'browser_os' ? browser : bridge).push(route);
  }
  return { browser, bridge };
}

export function buildOrderKotPrintPath(
  orderId: string,
  ticketIds?: readonly string[],
  width?: 58 | 80,
  autoPrint = true,
): string {
  const query = new URLSearchParams({ scope: 'order' });
  if (autoPrint) query.set('auto', '1');
  if (width) query.set('width', String(width));
  for (const id of ticketIds ?? []) query.append('ticket', id);
  return `/kot/${encodeURIComponent(orderId)}?${query.toString()}`;
}

function buildTicketKotPrintPath(ticketId: string, width?: 58 | 80, autoPrint = true): string {
  const query = new URLSearchParams();
  if (autoPrint) query.set('auto', '1');
  if (width) query.set('width', String(width));
  const suffix = query.size > 0 ? `?${query.toString()}` : '';
  return `/kot/${encodeURIComponent(ticketId)}${suffix}`;
}

/**
 * Copies printed so far, as the button shows them.
 *
 * The local count only ever rises, so taking the larger of the two is safe --
 * and it is what makes the button follow the server. A copy printed from the
 * counter, or by the bridge just after this page loaded, arrives on the next
 * 15-second refresh; the button used to keep the mount-time value and still
 * offer "Print KOT" for a ticket the tag beside it already called "Printed ×1".
 */
export function resolvePrintCount(local: number, fromServer: number): number {
  return Math.max(local, fromServer);
}

/**
 * Print / Reprint button for a single station KOT slip.
 * Uses local Print Bridge silently when paired & matched to a non-browser printer;
 * otherwise opens the clean thermal browser print page (`/kot/[id]?auto=1`).
 */
export function KotTicketPrintButton({
  ticket,
  printers = [],
  live = true,
  printerUnavailable = false,
  size = 'sm',
  tone,
  onPrinted,
}: {
  ticket: KotTicketSummary;
  printers?: readonly PrinterSummary[];
  live?: boolean;
  printerUnavailable?: boolean;
  size?: 'sm' | 'md';
  tone?: 'primary' | 'ghost' | 'quiet';
  onPrinted?: (ticketId: string, nextCount: number) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [count, setCount] = useState(ticket.printCount);
  const [error, setError] = useState<string | null>(null);
  const [canBrowserFallback, setCanBrowserFallback] = useState(false);
  const [needsCheck, setNeedsCheck] = useState(false);

  const shownCount = resolvePrintCount(count, ticket.printCount);
  const isReprint = shownCount > 0;
  const resolvedTone = tone ?? (isReprint ? 'ghost' : 'primary');
  const printer = pickKotPrinter(printers, ticket.stationKey);
  const widthMm: 58 | 80 = printer?.paperWidth === '58mm' ? 58 : 80;

  async function handlePrint() {
    setError(null);
    setCanBrowserFallback(false);
    setNeedsCheck(false);

    if (!live) {
      if (!openBrowserKot(buildTicketKotPrintPath(ticket.id, widthMm))) {
        setError('Allow pop-ups for this site to open the browser print sheet.');
        setCanBrowserFallback(true);
      }
      return;
    }

    const bridgeUrl = getConfiguredPrintBridgeUrl();
    const useBridge =
      !printerUnavailable && Boolean(bridgeUrl) && printer !== null && printer.connectionType !== 'browser_os';

    if (!useBridge) {
      if (!openBrowserKot(
        buildTicketKotPrintPath(
          ticket.id,
          printerUnavailable ? undefined : widthMm,
          !printerUnavailable,
        ),
      )) {
        setError('Allow pop-ups for this site to open the browser print sheet.');
        setCanBrowserFallback(true);
      }
      return;
    }

    setBusy(true);
    try {
      const nextCopy = shownCount + 1;
      const job = buildThermalKotJob(ticket, {
        widthMm,
        copyNumber: nextCopy,
        isReprint: nextCopy > 1,
        printerTarget: toPrinterTarget(printer),
      });
      const res = await sendKotToLocalPrintBridge(job, bridgeUrl);
      if (!res.ok) {
        if (res.state !== 'unconfirmed') {
          try {
            await recordKotPrintAction({
              ticketId: ticket.id,
              channel: 'bridge_manual',
              ok: false,
              printerId: printer?.id ?? null,
              printerName: printer?.name ?? null,
              error: res.error,
            });
          } catch {
            // The bridge outcome is still reported below; the board remains the source of truth.
          }
        }
        setError(
          res.state === 'unconfirmed'
            ? `${res.error} Check the bridge before retrying or using browser print.`
            : res.error,
        );
        setNeedsCheck(res.state === 'unconfirmed');
        setCanBrowserFallback(res.state !== 'unconfirmed');
        return;
      }
      if (res.state === 'queued') {
        setNeedsCheck(true);
        setError(`${ticket.kotCode} is still queued at the Print Bridge. Its print status was not marked; check the bridge before retrying.`);
        return;
      }

      let rec: Awaited<ReturnType<typeof recordKotPrintAction>>;
      try {
        rec = await recordKotPrintAction({
          ticketId: ticket.id,
          channel: 'bridge_manual',
          ok: true,
          printerId: printer?.id ?? null,
          printerName: printer?.name ?? null,
        });
      } catch {
        rec = { ok: false, error: 'The print status could not be saved.' };
      }
      if (!rec.ok) {
        setNeedsCheck(true);
        setError('The bridge reported a completed print, but KOT status could not be saved. Check the board before retrying.');
        return;
      }
      setCount(rec.printCount);
      onPrinted?.(ticket.id, rec.printCount);
    } catch (cause) {
      setNeedsCheck(true);
      setError(cause instanceof Error ? cause.message : 'KOT print status could not be confirmed. Check the bridge before retrying.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className={error ? feedbackClass : undefined}>
      <button
        type="button"
        onClick={() => void handlePrint()}
        disabled={busy || needsCheck}
        className={btn(resolvedTone, size)}
      >
        {busy
          ? 'Printing…'
          : needsCheck
            ? 'Print status uncertain'
            : isReprint
              ? `Reprint (${shownCount})`
              : 'Print KOT'}
      </button>
      {error ? <span role="alert" className="text-[12px] leading-[1.35] text-[var(--p-alert)]">{error}</span> : null}
      {canBrowserFallback ? (
        <button
          type="button"
          onClick={() => {
            if (!openBrowserKot(
              buildTicketKotPrintPath(
                ticket.id,
                printerUnavailable ? undefined : widthMm,
                !printerUnavailable,
              ),
            )) {
              setError('Allow pop-ups for this site to open the browser print sheet.');
            } else {
              setError(null);
              setCanBrowserFallback(false);
            }
          }}
          title="Check whether the bridge printed before using browser fallback."
          className={btn('quiet', 'sm')}
        >
          Browser print
        </button>
      ) : null}
      {needsCheck ? (
        <button
          type="button"
          onClick={() => window.location.reload()}
          className={btn('quiet', 'sm')}
        >
          Refresh KOT status
        </button>
      ) : null}
    </span>
  );
}

/**
 * Compact 1-click KOT button for an order (prints all split station KOTs).
 * Used on Orders, Counter, Bill, and Dashboard rows (never on /kitchen).
 */
export function OrderKotPrintButton({
  orderId,
  label,
  printedCount = 0,
  live = true,
  tone = 'ghost',
  size = 'sm',
  className = '',
}: {
  orderId: string;
  label?: string;
  printedCount?: number;
  live?: boolean;
  tone?: 'primary' | 'ghost' | 'quiet';
  size?: 'sm' | 'md';
  className?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(printedCount > 0);
  const [failed, setFailed] = useState(false);
  const [needsCheck, setNeedsCheck] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleClick() {
    setFailed(false);
    setNeedsCheck(false);
    setError(null);
    const browserPath = buildOrderKotPrintPath(orderId);
    if (!live) {
      if (!openBrowserKot(browserPath)) {
        setFailed(true);
        setError('Allow pop-ups for this site to open the browser print sheet.');
      }
      return;
    }

    const bridgeUrl = getConfiguredPrintBridgeUrl();
    if (!bridgeUrl) {
      if (!openBrowserKot(browserPath)) {
        setFailed(true);
        setError('Allow pop-ups for this site to open the browser print sheet.');
      } else {
        setNeedsCheck(true);
        setError('Browser print opened. Confirm the print result on the slip page; this button does not mark it printed automatically.');
      }
      return;
    }

    // Reserve a tab during the click gesture. Browser/OS printers are only
    // known after the server action, when browsers may block a late window.open.
    const browserWindow = reserveBrowserKotWindow();
    setBusy(true);
    try {
      const res = await getOrderKotsForPrintAction(orderId);
      if (!res.ok || res.tickets.length === 0) {
        if (browserWindow?.location.href === 'about:blank') browserWindow.close();
        setFailed(true);
        setError(res.ok ? 'No KOT ready for this order.' : res.error);
        return;
      }

      const unprinted = res.tickets.filter((t) => t.printCount === 0);
      const batch = unprinted.length > 0 ? unprinted : res.tickets;
      let anyFail = false;
      let needsCheck = false;
      const statusMessages: string[] = [];

      if (res.printerUnavailable) {
        if (browserWindow) {
          browserWindow.location.replace(buildOrderKotPrintPath(orderId, batch.map((t) => t.id), undefined, false));
          needsCheck = true;
          statusMessages.push('Saved printer settings could not be read. Choose a width and confirm the print result on the slip page.');
        } else {
          anyFail = true;
          statusMessages.push('Allow pop-ups for this site to print KOTs while printer settings are unavailable.');
        }
      } else {
        const routes = splitKotPrintBatch(batch, res.printers);
        if (routes.browser.length > 0) {
          if (browserWindow) {
            browserWindow.location.replace(
              buildOrderKotPrintPath(
                orderId,
                routes.browser.map(({ ticket }) => ticket.id),
              ),
            );
            needsCheck = true;
            statusMessages.push('Browser print opened. Confirm its result on the slip page; this button does not mark it printed automatically.');
          } else {
            anyFail = true;
            statusMessages.push('Allow pop-ups for this site to open the browser print sheet.');
          }
        } else if (browserWindow?.location.href === 'about:blank') {
          browserWindow.close();
        }

        for (const { ticket, printer } of routes.bridge) {
          const nextCopy = ticket.printCount + 1;
          const job = buildThermalKotJob(ticket, {
            widthMm: printer?.paperWidth === '58mm' ? 58 : 80,
            copyNumber: nextCopy,
            isReprint: nextCopy > 1,
            printerTarget: toPrinterTarget(printer),
          });
          const sendRes = await sendKotToLocalPrintBridge(job, bridgeUrl);
          if (!sendRes.ok) {
            if (sendRes.state !== 'unconfirmed') {
              try {
                await recordKotPrintAction({
                  ticketId: ticket.id,
                  channel: 'bridge_manual',
                  ok: false,
                  printerId: printer?.id ?? null,
                  printerName: printer?.name ?? null,
                  error: sendRes.error,
                });
              } catch {
                // Do not hide the bridge result if its audit write also failed.
              }
            }
            if (sendRes.state === 'unconfirmed') {
              needsCheck = true;
              statusMessages.push(`${sendRes.error} Check the bridge before retrying.`);
            } else {
              anyFail = true;
              statusMessages.push(sendRes.error);
            }
            continue;
          }
          if (sendRes.state === 'queued') {
            needsCheck = true;
            statusMessages.push(`${ticket.kotCode} is still queued at the Print Bridge; it has not been marked printed. Check the bridge before retrying.`);
            continue;
          }

          let recordRes: Awaited<ReturnType<typeof recordKotPrintAction>>;
          try {
            recordRes = await recordKotPrintAction({
              ticketId: ticket.id,
              channel: 'bridge_manual',
              ok: true,
              printerId: printer?.id ?? null,
              printerName: printer?.name ?? null,
            });
          } catch {
            recordRes = { ok: false, error: 'The print result could not be saved.' };
          }
          if (!recordRes.ok) {
            needsCheck = true;
            statusMessages.push('The bridge reported a completed slip, but its print record could not be confirmed. Check KOT status before retrying.');
          }
        }
      }

      if (needsCheck) {
        setNeedsCheck(true);
        setError(statusMessages.join(' ') || 'Some KOT slips could not be confirmed. Check the KOT board before retrying.');
      } else if (anyFail) {
        setFailed(true);
        setError(statusMessages.join(' ') || 'Some KOT slips could not be confirmed. Check the KOT board before retrying.');
      } else {
        setDone(true);
      }
    } catch (cause) {
      if (browserWindow?.location.href === 'about:blank') browserWindow.close();
      setFailed(true);
      setError(cause instanceof Error ? cause.message : 'KOT printing could not be prepared. Try again.');
    } finally {
      setBusy(false);
    }
  }

  const text = busy
    ? 'Printing…'
    : needsCheck
      ? 'Print status uncertain'
      : failed
        ? 'Retry KOT'
        : label ?? (done ? 'Reprint KOT' : 'KOT');

  return (
    <span className={error ? feedbackClass : undefined}>
      <button
        type="button"
        onClick={() => void handleClick()}
        disabled={busy || needsCheck}
        title={error ?? undefined}
        className={`${btn(tone, size)} ${className}`.trim()}
      >
        {text}
      </button>
      {error ? <span role="alert" className="text-[12px] leading-[1.35] text-[var(--p-alert)]">{error}</span> : null}
      {needsCheck ? (
        <Link href="/dashboard/kot" className={btn('quiet', 'sm')}>
          Open KOT board
        </Link>
      ) : null}
    </span>
  );
}

'use client';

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

function openBrowserKot(path: string) {
  window.open(path, '_blank', 'noopener,noreferrer');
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
  size = 'sm',
  tone,
  onPrinted,
}: {
  ticket: KotTicketSummary;
  printers?: readonly PrinterSummary[];
  live?: boolean;
  size?: 'sm' | 'md';
  tone?: 'primary' | 'ghost' | 'quiet';
  onPrinted?: (ticketId: string, nextCount: number) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [count, setCount] = useState(ticket.printCount);
  const [error, setError] = useState<string | null>(null);

  const shownCount = resolvePrintCount(count, ticket.printCount);
  const isReprint = shownCount > 0;
  const resolvedTone = tone ?? (isReprint ? 'ghost' : 'primary');

  async function handlePrint() {
    setError(null);
    const printer = pickKotPrinter(printers, ticket.stationKey);
    const widthParam = printer?.paperWidth === '58mm' ? '58' : '80';

    if (!live) {
      openBrowserKot(`/kot/${encodeURIComponent(ticket.id)}?width=${widthParam}&auto=1`);
      return;
    }

    const bridgeUrl = getConfiguredPrintBridgeUrl();
    const useBridge = Boolean(bridgeUrl) && printer?.connectionType !== 'browser_os';

    if (!useBridge) {
      openBrowserKot(`/kot/${encodeURIComponent(ticket.id)}?width=${widthParam}&auto=1`);
      return;
    }

    setBusy(true);
    try {
      const nextCopy = shownCount + 1;
      const job = buildThermalKotJob(ticket, {
        widthMm: printer?.paperWidth === '58mm' ? 58 : 80,
        copyNumber: nextCopy,
        isReprint: nextCopy > 1,
        printerTarget: toPrinterTarget(printer),
      });
      const res = await sendKotToLocalPrintBridge(job, bridgeUrl);
      const rec = await recordKotPrintAction({
        ticketId: ticket.id,
        channel: 'bridge_manual',
        ok: res.ok,
        printerId: printer?.id ?? null,
        printerName: printer?.name ?? null,
        error: res.ok ? null : res.error,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      const nextCount = rec.ok ? rec.printCount : nextCopy;
      setCount(nextCount);
      onPrinted?.(ticket.id, nextCount);
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex items-center gap-1.5">
      <button
        type="button"
        onClick={() => void handlePrint()}
        disabled={busy}
        className={btn(resolvedTone, size)}
      >
        {busy ? 'Printing…' : isReprint ? `Reprint (${shownCount})` : 'Print KOT'}
      </button>
      {error ? (
        <button
          type="button"
          onClick={() => openBrowserKot(`/kot/${encodeURIComponent(ticket.id)}?auto=1`)}
          title={error}
          className={btn('quiet', 'sm')}
        >
          Browser print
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

  async function handleClick() {
    setFailed(false);
    if (!live) {
      openBrowserKot(`/kot/${encodeURIComponent(orderId)}?scope=order&auto=1`);
      return;
    }

    const bridgeUrl = getConfiguredPrintBridgeUrl();
    if (!bridgeUrl) {
      openBrowserKot(`/kot/${encodeURIComponent(orderId)}?scope=order&auto=1`);
      return;
    }

    setBusy(true);
    try {
      const res = await getOrderKotsForPrintAction(orderId);
      if (!res.ok || res.tickets.length === 0) {
        setFailed(true);
        return;
      }

      const unprinted = res.tickets.filter((t) => t.printCount === 0);
      const batch = unprinted.length > 0 ? unprinted : res.tickets;
      let anyBrowser = false;
      let anyFail = false;

      for (const ticket of batch) {
        const printer = pickKotPrinter(res.printers, ticket.stationKey);
        if (printer?.connectionType === 'browser_os') {
          anyBrowser = true;
          continue;
        }
        const nextCopy = ticket.printCount + 1;
        const job = buildThermalKotJob(ticket, {
          widthMm: printer?.paperWidth === '58mm' ? 58 : 80,
          copyNumber: nextCopy,
          isReprint: nextCopy > 1,
          printerTarget: toPrinterTarget(printer),
        });
        const sendRes = await sendKotToLocalPrintBridge(job, bridgeUrl);
        await recordKotPrintAction({
          ticketId: ticket.id,
          channel: 'bridge_manual',
          ok: sendRes.ok,
          printerId: printer?.id ?? null,
          printerName: printer?.name ?? null,
          error: sendRes.ok ? null : sendRes.error,
        });
        if (!sendRes.ok) anyFail = true;
      }

      if (anyBrowser) {
        openBrowserKot(`/kot/${encodeURIComponent(orderId)}?scope=order&auto=1`);
      }
      if (anyFail) {
        setFailed(true);
      } else {
        setDone(true);
      }
    } finally {
      setBusy(false);
    }
  }

  const text = busy
    ? 'Printing…'
    : failed
      ? 'Retry KOT'
      : label ?? (done ? 'Reprint KOT' : 'KOT');

  return (
    <button
      type="button"
      onClick={() => void handleClick()}
      disabled={busy}
      className={`${btn(tone, size)} ${className}`.trim()}
    >
      {text}
    </button>
  );
}

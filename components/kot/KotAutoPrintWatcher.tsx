'use client';

import { useEffect, useRef, useState } from 'react';
import { btn } from '@/components/owner/chrome';
import type { PrinterSummary } from '@/lib/db/printers';
import { pickKotPrinter, type KotTicketSummary } from '@/lib/kot';
import {
  buildThermalKotJob,
  getConfiguredPrintBridgeUrl,
  sendKotToLocalPrintBridge,
} from '@/lib/print-bridge';
import {
  claimKotAutoPrintAction,
  recordKotPrintAction,
} from '@/app/(staff)/dashboard/kot/actions';

type FailedJob = {
  ticket: KotTicketSummary;
  printer: PrinterSummary;
  error: string;
};

const POLL_INTERVAL_MS = 10_000;

/**
 * Silent, multi-tab-safe auto-print listener for station-split KOTs.
 * Mounted ONLY on non-kitchen staff surfaces (`/dashboard/*`, `/cashier`).
 * Does nothing unless a local Print Bridge URL is saved in this browser AND
 * the outlet has at least one thermal printer with `autoPrintKot = true`.
 */
export function KotAutoPrintWatcher({ enabled = true }: { enabled?: boolean }) {
  const [failed, setFailed] = useState<FailedJob[]>([]);
  const runningRef = useRef(false);
  const attemptedRef = useRef<Set<string>>(new Set());

  async function dispatchOne(ticket: KotTicketSummary, printer: PrinterSummary, copyNumber: number) {
    const bridgeUrl = getConfiguredPrintBridgeUrl();
    if (!bridgeUrl) return false;

    const job = buildThermalKotJob(ticket, {
      widthMm: printer.paperWidth === '58mm' ? 58 : 80,
      copyNumber,
      isReprint: copyNumber > 1,
      idempotencyKey: `kot:${ticket.id}:copy-${copyNumber}`,
      printerTarget: {
        printerId: printer.id,
        printerName: printer.name,
        connectionType: printer.connectionType,
        bridgePrinterName: printer.bridgePrinterName,
        networkHost: printer.networkHost,
        networkPort: printer.networkPort,
      },
    });

    const res = await sendKotToLocalPrintBridge(job, bridgeUrl);
    await recordKotPrintAction({
      ticketId: ticket.id,
      channel: 'bridge_auto',
      ok: res.ok,
      printerId: printer.id,
      printerName: printer.name,
      error: res.ok ? null : res.error,
    });

    if (!res.ok) {
      setFailed((prev) => {
        const rest = prev.filter((f) => f.ticket.id !== ticket.id);
        return [...rest.slice(-4), { ticket, printer, error: res.error }];
      });
      return false;
    }

    setFailed((prev) => prev.filter((f) => f.ticket.id !== ticket.id));
    return true;
  }

  useEffect(() => {
    if (!enabled) return;
    let active = true;

    async function poll() {
      if (!active || runningRef.current) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const bridgeUrl = getConfiguredPrintBridgeUrl();
      if (!bridgeUrl) return;

      runningRef.current = true;
      try {
        const res = await fetch('/api/staff/kot-pending', {
          method: 'GET',
          cache: 'no-store',
        });
        if (!res.ok) return;
        const body = (await res.json().catch(() => null)) as {
          hasAutoPrinters?: boolean;
          tickets?: KotTicketSummary[];
          printers?: PrinterSummary[];
        } | null;
        if (!body?.hasAutoPrinters || !Array.isArray(body.tickets) || !Array.isArray(body.printers)) {
          return;
        }

        for (const ticket of body.tickets) {
          if (!active) break;
          if (attemptedRef.current.has(ticket.id)) continue;

          const printer = pickKotPrinter(body.printers, ticket.stationKey, { autoOnly: true });
          if (!printer) continue;

          attemptedRef.current.add(ticket.id);
          const claim = await claimKotAutoPrintAction(ticket.id);
          if (!claim.ok || !claim.claimed) continue;

          await dispatchOne(ticket, printer, claim.copyNumber ?? 1);
        }
      } catch {
        // Silent retry on next tick.
      } finally {
        runningRef.current = false;
      }
    }

    void poll();
    const id = setInterval(() => void poll(), POLL_INTERVAL_MS);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [enabled]);

  if (failed.length === 0) return null;

  const latest = failed[failed.length - 1];
  return (
      <div
        role="status"
        className="fixed right-4 bottom-4 z-50 flex flex-wrap items-center gap-2 rounded-[var(--p-r-card)] border border-[var(--p-alert)]/40 bg-paper px-3.5 py-2.5 text-[12.5px] text-gink shadow-[var(--p-shadow-2)] print:hidden"
      >
      <span className="font-medium">
        {latest.ticket.kotCode} failed ({latest.printer.name})
      </span>
      <button
        type="button"
        className={btn('primary', 'sm')}
        onClick={() => void dispatchOne(latest.ticket, latest.printer, latest.ticket.printCount + 1)}
      >
        Retry
      </button>
      <a
        href={`/kot/${encodeURIComponent(latest.ticket.id)}?auto=1`}
        target="_blank"
        rel="noopener noreferrer"
        className={btn('ghost', 'sm')}
      >
        Browser print
      </a>
      <button
        type="button"
        aria-label="Dismiss"
        className={btn('quiet', 'sm')}
        onClick={() => setFailed((prev) => prev.filter((f) => f.ticket.id !== latest.ticket.id))}
      >
        ×
      </button>
    </div>
  );
}

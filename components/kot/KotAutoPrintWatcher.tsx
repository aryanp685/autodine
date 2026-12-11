'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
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
  status: 'failed' | 'pending';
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
  const [pollWarning, setPollWarning] = useState<string | null>(null);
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
    if (!res.ok && res.state === 'unconfirmed') {
      const error = `${res.error} The KOT remains claimed, not printed; check the bridge before retrying.`;
      setFailed((prev) => {
        const rest = prev.filter((f) => f.ticket.id !== ticket.id);
        return [...rest.slice(-4), { ticket, printer, error, status: 'pending' }];
      });
      return false;
    }

    if (!res.ok) {
      try {
        await recordKotPrintAction({
          ticketId: ticket.id,
          channel: 'bridge_auto',
          ok: false,
          printerId: printer.id,
          printerName: printer.name,
          error: res.error,
        });
      } catch {
        // Keep the local warning visible even if the audit RPC is unavailable.
      }
      setFailed((prev) => {
        const rest = prev.filter((f) => f.ticket.id !== ticket.id);
        return [...rest.slice(-4), { ticket, printer, error: res.error, status: 'failed' }];
      });
      return false;
    }

    if (res.state === 'queued') {
      const error = 'The bridge accepted this KOT but has not confirmed printing yet. Check the printer before retrying.';
      setFailed((prev) => {
        const rest = prev.filter((f) => f.ticket.id !== ticket.id);
        return [...rest.slice(-4), { ticket, printer, error, status: 'pending' }];
      });
      return false;
    }

    let recordResult: Awaited<ReturnType<typeof recordKotPrintAction>>;
    try {
      recordResult = await recordKotPrintAction({
        ticketId: ticket.id,
        channel: 'bridge_auto',
        ok: true,
        printerId: printer.id,
        printerName: printer.name,
      });
    } catch {
      recordResult = { ok: false, error: 'The print record could not be saved.' };
    }
    if (!recordResult.ok) {
      const error = 'The bridge reported a completed KOT, but the print record could not be confirmed. Check the board before retrying.';
      setFailed((prev) => {
        const rest = prev.filter((f) => f.ticket.id !== ticket.id);
        return [...rest.slice(-4), { ticket, printer, error, status: 'pending' }];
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
        const body = (await res.json().catch(() => null)) as {
          error?: string;
          hasAutoPrinters?: boolean;
          tickets?: KotTicketSummary[];
          printers?: PrinterSummary[];
        } | null;
        if (!res.ok) {
          const detail = typeof body?.error === 'string' ? body.error : `Request failed (${res.status}).`;
          setPollWarning(
            detail.toLowerCase().includes('auto-print')
              ? detail
              : `Auto-print could not check pending KOTs: ${detail}`,
          );
          return;
        }
        setPollWarning(null);
        if (!body) {
          setPollWarning('Auto-print received an invalid pending-KOT response. Check the KOT board.');
          return;
        }
        if (!body.hasAutoPrinters) return;
        if (!Array.isArray(body.tickets) || !Array.isArray(body.printers)) {
          setPollWarning('Auto-print received an incomplete pending-KOT response. Check the KOT board.');
          return;
        }

        for (const ticket of body.tickets) {
          if (!active) break;
          if (attemptedRef.current.has(ticket.id)) continue;

          const printer = pickKotPrinter(body.printers, ticket.stationKey, { autoOnly: true });
          if (!printer) continue;

          attemptedRef.current.add(ticket.id);
          const claim = await claimKotAutoPrintAction(ticket.id);
          if (!claim.ok) {
            attemptedRef.current.delete(ticket.id);
            setPollWarning('A pending KOT could not be claimed for auto-print. It will be retried; check the KOT board.');
            continue;
          }
          if (!claim.claimed) continue;

          await dispatchOne(ticket, printer, claim.copyNumber ?? 1);
        }
      } catch {
        setPollWarning('Auto-print could not check or dispatch a pending KOT. It will retry; check the KOT board before printing again.');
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

  if (failed.length === 0 && !pollWarning) return null;

  const latest = failed[failed.length - 1];
  return (
    <div className="fixed right-4 bottom-4 z-50 flex max-w-[calc(100vw-2rem)] flex-col items-start gap-2 print:hidden">
      {pollWarning ? (
        <div
          role="status"
          className="flex flex-wrap items-center gap-2 rounded-[var(--p-r-card)] border border-[var(--p-alert)]/40 bg-paper px-3.5 py-2.5 text-[12.5px] text-gink shadow-[var(--p-shadow-2)]"
        >
          <span className="font-medium">Auto-print paused</span>
          <span className="max-w-[320px] text-[11px] leading-[1.35]">{pollWarning}</span>
          <Link href="/dashboard/kot" className={btn('quiet', 'sm')}>
            Open KOT board
          </Link>
        </div>
      ) : null}
      {latest ? (
        <div
          role="status"
          className="flex flex-wrap items-center gap-2 rounded-[var(--p-r-card)] border border-[var(--p-alert)]/40 bg-paper px-3.5 py-2.5 text-[12.5px] text-gink shadow-[var(--p-shadow-2)]"
        >
          <span className="font-medium">
            {latest.status === 'pending' ? 'Print not confirmed' : 'Print failed'} · {latest.ticket.kotCode} ({latest.printer.name})
          </span>
          <span className="max-w-[280px] text-[11px] leading-[1.35]">{latest.error}</span>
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
      ) : null}
    </div>
  );
}

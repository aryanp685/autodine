import type { Metadata } from 'next';
import Link from 'next/link';
import { InvoiceHistoryScreen } from '@/components/screens/InvoiceHistoryScreen';
import { OpsSurface } from '@/components/owner/OpsSurface';
import { StaffIcon } from '@/components/owner/KpiGlyph';
import { EinvoiceReconciliationPanel } from '@/components/screens/EinvoiceReconciliationPanel';
import { InvoiceNotesPanel, type NoteSourceDocument } from '@/components/screens/InvoiceNotesPanel';
import { getInvoiceHistory } from '@/lib/db/invoice-history';
import { getInvoiceNotes } from '@/lib/db/invoice-notes';
import { getEinvoiceReconciliation } from '@/lib/db/einvoice-reconciliation';
import { getOutletBar } from '@/lib/db/outlet-bar';

export const metadata: Metadata = { title: 'Invoice history · AutoDine', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function InvoiceHistoryPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const params = await searchParams;
  const requestedPage = params.page ? Number(params.page) : 1;
  const [result, outlet, reconciliation, notesResult] = await Promise.all([
    getInvoiceHistory({ page: requestedPage }),
    getOutletBar(),
    getEinvoiceReconciliation(),
    getInvoiceNotes(),
  ]);
  const reconciliationPanel =
    reconciliation.ok && reconciliation.visible ? <EinvoiceReconciliationPanel rows={reconciliation.rows} /> : null;
  if (!result.ok) {
    const message = result.reason === 'role-denied'
      ? 'Invoice history is available only to owner, manager and cashier roles.'
      : result.reason === 'unconfigured'
        ? 'Connect the restaurant database to view saved invoice history.'
        : result.reason === 'unavailable'
          ? 'We could not read the invoice ledger right now. No partial figures or stale rows are being shown. Refresh in a moment or ask an administrator to check the database connection.'
          : 'Sign in with an authorized restaurant account to view invoice history.';
    const status = result.reason === 'unconfigured'
      ? 'Not connected'
      : result.reason === 'unavailable'
        ? 'Temporarily unavailable'
        : result.reason === 'role-denied'
          ? 'Access restricted'
          : 'Sign-in needed';
    return (
      <main data-surface="owner" className="min-h-dvh bg-paper text-gink">
        <OpsSurface tone="welcome">
          <header className="overview-welcome invoices-hero">
            <div className="overview-welcome-copy">
              <p className="overview-eyebrow"><span aria-hidden="true" /> Billing · {status.toLowerCase()}</p>
              <h1>Invoice history</h1>
              <div className="overview-actions">
                <Link href="/dashboard" className="overview-action-primary">
                  Back to overview <span aria-hidden="true">→</span>
                </Link>
                <Link href="/dashboard/settings" className="overview-action-secondary">
                  Open settings <span aria-hidden="true">→</span>
                </Link>
              </div>
            </div>
            <div className="overview-clock">
              <span className="overview-clock-label">Status</span>
              <strong>{status}</strong>
            </div>
          </header>
          <section className="ledger-empty" aria-label="Invoice history unavailable">
            <span className="ledger-empty-mark" aria-hidden="true">
              <StaffIcon name="receipt" size={22} />
            </span>
            <h2>Invoice history unavailable</h2>
            <p>{message}</p>
          </section>
        </OpsSurface>
      </main>
    );
  }
  // Notes are owner/manager-only; cashiers keep plain invoice history. If the
  // notes migration has not been applied, say so — never pretend notes don't exist.
  const notesPanel = notesResult.ok
    ? (
      <InvoiceNotesPanel
        notes={notesResult.notes}
        sources={noteSources(result.rows)}
      />
    )
    : notesResult.reason === 'unconfigured'
      ? (
        <section aria-label="Credit and debit notes unavailable" className="mb-6 rounded-[14px] border border-hair bg-card p-5">
          <h2 className="text-[13px] font-semibold tracking-[0.02em] text-gink">Credit &amp; debit notes unavailable</h2>
          <p className="mt-2 text-[11.5px] leading-[1.5] text-gink-64">
            This deployment does not have the credit/debit-note tables yet (migration 20261114000500, not applied
            outside the disposable test environment). No note can be issued or shown here.
          </p>
        </section>
      )
      : null;
  return (
    <InvoiceHistoryScreen
      rows={result.rows}
      outlet={outlet}
      page={result.page}
      pageSize={result.pageSize}
      totalSessions={result.totalSessions}
      timezone={result.timezone}
      einvoiceFollowUps={<>{reconciliationPanel}{notesPanel}</>}
    />
  );
}

/** Issued GST documents on the current history page are the note-eligible
 * sources. Older documents remain reachable through the history pager. */
function noteSources(rows: { invoice: { id: string; number: string; status: 'issued' | 'voided'; totalPaise: number | null; documentType: 'receipt' | 'gst_tax_invoice' | 'bill_of_supply' } | null }[]): NoteSourceDocument[] {
  const seen = new Map<string, NoteSourceDocument>();
  for (const row of rows) {
    const invoice = row.invoice;
    if (!invoice || invoice.status !== 'issued') continue;
    if (invoice.documentType !== 'gst_tax_invoice' && invoice.documentType !== 'bill_of_supply') continue;
    if (!seen.has(invoice.id)) {
      seen.set(invoice.id, {
        invoiceId: invoice.id,
        number: invoice.number,
        documentType: invoice.documentType,
        totalPaise: invoice.totalPaise,
      });
    }
  }
  return [...seen.values()];
}

import Link from 'next/link';
import type { ReactNode } from 'react';
import {
  Notice,
  OwnerPage,
  Panel,
  TableWrap,
  Td,
  Th,
  Tr,
  Tag,
  btn,
  tableClass,
} from '@/components/owner/chrome';
import { OpsSurface } from '@/components/owner/OpsSurface';
import { KpiIcon, KpiWave, StaffIcon } from '@/components/owner/KpiGlyph';
import type { InvoiceHistoryRow } from '@/lib/db/invoice-history';
import { formatBillMoney } from '@/lib/bill';
import type { OutletBar } from '@/lib/outlets';

function when(value: string, timeZone: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(date);
  } catch {
    return date.toISOString();
  }
}

const DOCUMENT_LABEL: Record<'receipt' | 'gst_tax_invoice' | 'bill_of_supply', string> = {
  receipt: 'Receipt',
  gst_tax_invoice: 'Tax invoice',
  bill_of_supply: 'Bill of supply',
};

/** A page-level amount is shown only when every issued document has a valid
 *  total and their sum still fits the safe integer range. */
function summarise(rows: InvoiceHistoryRow[]) {
  const issuedDocuments = rows.filter((row) => row.invoice?.status === 'issued');
  let value = 0;
  let valueOverflow = false;
  for (const row of issuedDocuments) {
    const documentValue = row.invoice?.totalPaise;
    if (documentValue == null) continue;
    const next = value + documentValue;
    if (!Number.isSafeInteger(next)) valueOverflow = true;
    value = next;
  }
  const unreadableTotals = issuedDocuments.filter((row) => row.invoice?.totalPaise == null).length;
  const unpaid = issuedDocuments.filter((row) => row.invoice?.paymentStatus === 'unpaid').length;
  const unverifiedPayment = issuedDocuments.filter((row) => row.invoice?.paymentStatus == null).length;
  const voided = rows.filter((row) => row.invoice?.status === 'voided').length;
  const missing = rows.filter((row) => !row.invoice).length;
  const irpAttention = issuedDocuments.filter((row) =>
    row.invoice?.documentType === 'gst_tax_invoice' &&
    row.invoice.irpStatus !== 'not_required' &&
    row.invoice.irpStatus !== 'generated',
  ).length;
  const needsReview = rows.filter((row) => {
    const invoice = row.invoice;
    return !invoice || invoice.status === 'voided' || invoice.totalPaise == null || invoice.paymentStatus == null ||
      (invoice.documentType === 'gst_tax_invoice' && invoice.irpStatus !== 'not_required' && invoice.irpStatus !== 'generated');
  }).length;
  const valueComplete = issuedDocuments.length > 0 && unreadableTotals === 0 && !valueOverflow;

  return {
    closed: rows.length,
    issued: issuedDocuments.length,
    paid: issuedDocuments.filter((row) => row.invoice?.paymentStatus === 'paid').length,
    unpaid,
    unverifiedPayment,
    voided,
    missing,
    irpAttention,
    unreadableTotals,
    needsReview,
    value: valueComplete ? value : null,
    valueComplete,
    valueOverflow,
  };
}

function locationLabel(row: InvoiceHistoryRow): string {
  if (row.channel === 'takeaway') {
    return !row.tableLabel || row.tableLabel === 'Takeaway' ? 'Takeaway' : `Takeaway · ${row.tableLabel}`;
  }
  if (row.channel === 'delivery') {
    return !row.tableLabel || row.tableLabel === 'Delivery' ? 'Delivery' : `Delivery · ${row.tableLabel}`;
  }
  return row.tableLabel ? `Table ${row.tableLabel}` : 'Dine-in table';
}

function irpLabel(status: NonNullable<InvoiceHistoryRow['invoice']>['irpStatus']): string | null {
  switch (status) {
    case 'pending': return 'IRN pending';
    case 'failed': return 'IRN failed';
    case 'cancelled': return 'IRN cancelled';
    case 'unknown': return 'IRN status unknown';
    default: return null;
  }
}

export function InvoiceHistoryScreen({
  rows,
  outlet,
  einvoiceFollowUps,
  page = 1,
  pageSize = 50,
  totalSessions = rows.length,
  timezone = 'Asia/Kolkata',
}: {
  rows: InvoiceHistoryRow[];
  outlet: OutletBar | null;
  einvoiceFollowUps?: ReactNode;
  page?: number;
  pageSize?: number;
  totalSessions?: number;
  timezone?: string;
}) {
  const totals = summarise(rows);
  const pageCount = Math.max(1, Math.ceil(totalSessions / pageSize));
  return (
    <OwnerPage active="invoices" outlet={outlet} signOut wide>
      <OpsSurface tone="welcome">
      <header className="overview-welcome invoices-hero">
        <div className="overview-welcome-copy">
          <p className="overview-eyebrow"><span aria-hidden="true" /> Billing · closed table sessions</p>
          <h1>Invoice history</h1>
          <div className="overview-actions">
            <Link href="/dashboard/orders" className="overview-action-primary">
              Order ledger <span aria-hidden="true">↗</span>
            </Link>
            <Link href="/cashier" className="overview-action-secondary">
              Counter billing <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
        <div className="overview-clock">
          <span className="overview-clock-label">On this page</span>
          <strong>{totals.issued} document{totals.issued === 1 ? '' : 's'} issued</strong>
          <span>
            {totals.closed === 0
              ? totalSessions === 0 ? 'no closed sessions yet' : 'no sessions on this page'
              : `${totals.paid} paid${totals.unpaid > 0 ? ` · ${totals.unpaid} unpaid` : ''}${totals.unverifiedPayment > 0 ? ` · ${totals.unverifiedPayment} status unverified` : ''}`}
          </span>
        </div>
      </header>

      {outlet?.operatingMode === 'mode_a' ? (
        <Notice
          tone="plain"
          label={`Mode A · Alongside ${outlet.posIntegrationName || 'your existing POS'}`}
          action={
            <Link href="/dashboard/settings#settings-operating-mode" className={btn('ghost', 'sm')}>
              Switch to Mode B
            </Link>
          }
        >
          Invoices are currently issued in your existing POS. Switch to Mode B in Settings whenever
          you want AutoDine to issue GST tax invoices, e-Invoice IRNs, and thermal receipts.
        </Notice>
      ) : null}

      {rows.length > 0 ? (
        <section aria-label="Invoice history summary for this page" className="ledger-stats">
          <div className="ledger-stat">
            <div className="staff-kpi-row">
              <KpiIcon name="receipt" tone="forest" />
              <div className="staff-kpi-body">
                <span className="ledger-stat-label">Documents issued</span>
                <strong className="ledger-stat-value">{totals.issued}</strong>
                <span className="ledger-stat-note">
                  of {totals.closed} closed session{totals.closed === 1 ? '' : 's'} on this page
                </span>
              </div>
            </div>
            <KpiWave tone="green" variant="a" id="inv-wave-issued" />
          </div>
          <div className="ledger-stat">
            <div className="staff-kpi-row">
              <KpiIcon name="wallet" tone="orange" />
              <div className="staff-kpi-body">
                <span className="ledger-stat-label">Issued value</span>
                <strong className="ledger-stat-value">
                  {totals.value == null ? '—' : formatBillMoney(totals.value)}
                </strong>
                <span className="ledger-stat-note">
                  {totals.issued === 0
                    ? 'no issued documents on this page'
                    : totals.unreadableTotals > 0
                      ? `${totals.unreadableTotals} total${totals.unreadableTotals === 1 ? '' : 's'} unreadable · amount withheld`
                      : totals.valueOverflow
                        ? 'aggregate outside safe range · amount withheld'
                        : `all ${totals.issued} issued documents on this page`}
                </span>
              </div>
            </div>
            <KpiWave tone="orange" variant="b" id="inv-wave-value" />
          </div>
          <div className="ledger-stat" data-tone="calm">
            <div className="staff-kpi-row">
              <KpiIcon name="check" tone="pine" />
              <div className="staff-kpi-body">
                <span className="ledger-stat-label">Settled</span>
                <strong className="ledger-stat-value">{totals.paid}</strong>
                <span className="ledger-stat-note">
                  {totals.issued === 0
                    ? 'no issued documents on this page'
                    : [
                        totals.unpaid > 0 ? `${totals.unpaid} unpaid` : null,
                        totals.unverifiedPayment > 0 ? `${totals.unverifiedPayment} status unavailable` : null,
                      ].filter(Boolean).join(' · ') || 'all issued documents marked paid in snapshot'}
                </span>
              </div>
            </div>
            <KpiWave tone="green" variant="c" id="inv-wave-paid" />
          </div>
          <div className="ledger-stat" data-tone={totals.needsReview > 0 ? 'due' : undefined}>
            <div className="staff-kpi-row">
              <KpiIcon name="alert" tone={totals.needsReview > 0 ? 'due' : 'orange'} />
              <div className="staff-kpi-body">
                <span className="ledger-stat-label">Needs review</span>
                <strong className="ledger-stat-value">{totals.needsReview}</strong>
                <span className="ledger-stat-note">
                  {totals.needsReview > 0
                    ? [
                        totals.missing > 0 ? `${totals.missing} not issued` : null,
                        totals.voided > 0 ? `${totals.voided} voided` : null,
                        totals.unreadableTotals > 0 ? `${totals.unreadableTotals} total unreadable` : null,
                        totals.unverifiedPayment > 0 ? `${totals.unverifiedPayment} payment status unavailable` : null,
                        totals.irpAttention > 0 ? `${totals.irpAttention} IRN unresolved` : null,
                      ].filter(Boolean).join(' · ')
                    : 'no known gaps on this page'}
                </span>
              </div>
            </div>
            <KpiWave tone="orange" variant="d" id="inv-wave-look" />
          </div>
        </section>
      ) : null}

      {einvoiceFollowUps}

      {!rows.length ? (
        <section className="ledger-empty" aria-label="No closed sessions on this page">
          <span className="ledger-empty-mark" aria-hidden="true">
            <StaffIcon name="receipt" size={22} />
          </span>
          <h2>{totalSessions === 0 ? 'No closed table sessions yet' : 'No sessions on this page'}</h2>
          {totalSessions === 0 ? (
            <Link href="/cashier" className="staff-action-forest">
              Open counter billing <span aria-hidden="true">→</span>
            </Link>
          ) : (
            <Link href={`/dashboard/invoices?page=${Math.max(1, page - 1)}`} className="staff-action-forest">
              Go to previous page <span aria-hidden="true">→</span>
            </Link>
          )}
        </section>
      ) : (
        <>
          <Panel
            title={`Closed sessions ${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, totalSessions)} of ${totalSessions}`}
            meta={`Newest first · page ${page} of ${pageCount}`}
            className="invoices-ledger"
            bodyClassName=""
          >
            <ul className="divide-y divide-hair sm:hidden">
              {rows.map((row) => {
                const documentLabel = row.invoice ? row.invoice.number : 'Document not issued';
                const voided = row.invoice?.status === 'voided';
                const irp = row.invoice ? irpLabel(row.invoice.irpStatus) : null;
                return (
                  <li
                    key={row.sessionId}
                    className={['flex flex-col gap-2 px-4 py-3', voided ? 'bg-paper-deep' : '']
                      .filter(Boolean)
                      .join(' ')}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span
                          className={[
                            'block truncate text-[13px] font-semibold text-gink',
                            voided ? 'line-through decoration-hair-strong' : '',
                          ]
                            .filter(Boolean)
                            .join(' ')}
                        >
                          {row.invoice ? (
                            <Link
                              className="underline decoration-hair-strong underline-offset-2 hover:text-gink"
                              href={`/invoice/${row.invoice.id}`}
                            >
                              {documentLabel}
                            </Link>
                          ) : (
                            documentLabel
                          )}
                        </span>
                        <span className="mt-0.5 block text-[11.5px] text-gink-64">
                          {locationLabel(row)}{row.tableLabelIsCurrent ? ' · current label' : ''} · {when(row.closedAt, timezone)}
                        </span>
                        {row.invoice ? (
                          <span className="mt-1 flex flex-wrap items-center gap-1.5 text-[10.5px] text-gink-46">
                            {DOCUMENT_LABEL[row.invoice.documentType]}
                            {voided ? <Tag tone="failed">Voided</Tag> : null}
                            {row.invoice.supersedesInvoiceId ? <Tag tone="neutral">Replacement</Tag> : null}
                            {irp ? <Tag tone="due">{irp}</Tag> : null}
                          </span>
                        ) : null}
                      </div>
                      {row.invoice ? (
                        row.invoice.paymentStatus ? (
                          <Tag tone={row.invoice.paymentStatus === 'paid' ? 'live' : 'due'}>
                            <span className="capitalize">{row.invoice.paymentStatus}</span>
                          </Tag>
                        ) : (
                          <Tag tone="neutral">Unverified</Tag>
                        )
                      ) : (
                        <Tag tone="neutral">No document</Tag>
                      )}
                    </div>
                    <div className="flex items-baseline justify-between gap-3 border-t border-hair/60 pt-2 text-[11.5px] text-gink-46 tabular-nums">
                      <span className="font-mono">{row.sessionId.slice(0, 8).toUpperCase()}</span>
                      <span className="text-[13.5px] font-semibold text-gink">
                        {row.invoice?.totalPaise == null ? '—' : formatBillMoney(row.invoice.totalPaise)}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="hidden sm:block">
              <TableWrap>
                <table className={tableClass}>
                  <thead>
                    <tr>
                      <Th>Document</Th>
                      <Th>Location</Th>
                      <Th>Closed</Th>
                      <Th align="right">Final total</Th>
                      <Th>Payment</Th>
                      <Th align="right">Session</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => <HistoryRow key={row.sessionId} row={row} timezone={timezone} />)}
                  </tbody>
                </table>
              </TableWrap>
            </div>
          </Panel>
          {pageCount > 1 ? (
            <nav aria-label="Invoice history pages" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-hair bg-card px-4 py-3">
              <span className="text-[11.5px] text-gink-64">Page {page} of {pageCount} · {totalSessions} closed sessions</span>
              <div className="flex items-center gap-2">
                {page > 1 ? (
                  <Link href={`/dashboard/invoices?page=${page - 1}`} rel="prev" className={btn('ghost', 'sm')}>
                    ← Newer
                  </Link>
                ) : <span className="px-2 py-1 text-[11.5px] text-gink-46">Newest page</span>}
                {page < pageCount ? (
                  <Link href={`/dashboard/invoices?page=${page + 1}`} rel="next" className={btn('ghost', 'sm')}>
                    Older →
                  </Link>
                ) : <span className="px-2 py-1 text-[11.5px] text-gink-46">Oldest page</span>}
              </div>
            </nav>
          ) : null}
        </>
      )}
      </OpsSurface>
    </OwnerPage>
  );
}

function HistoryRow({ row, timezone }: { row: InvoiceHistoryRow; timezone: string }) {
  const documentLabel = row.invoice ? row.invoice.number : 'Document not issued';
  const voided = row.invoice?.status === 'voided';
  const irp = row.invoice ? irpLabel(row.invoice.irpStatus) : null;
  return (
    <Tr className={voided ? 'bg-paper-deep' : undefined}>
      <Td>
        <div className="flex flex-col gap-1">
          <span className={voided ? 'font-medium line-through decoration-hair-strong' : 'font-medium'}>
            {row.invoice ? (
              <Link className="underline decoration-hair-strong underline-offset-2 hover:text-gink" href={`/invoice/${row.invoice.id}`}>
                {documentLabel}
              </Link>
            ) : documentLabel}
          </span>
          <span className="flex flex-wrap items-center gap-1.5">
            {row.invoice ? (
              <span className="text-[11.5px] text-gink-46">{DOCUMENT_LABEL[row.invoice.documentType]}</span>
            ) : null}
            {voided ? <Tag tone="failed">Voided</Tag> : null}
            {row.invoice?.supersedesInvoiceId ? <Tag tone="neutral">Replacement</Tag> : null}
            {irp ? <Tag tone="due">{irp}</Tag> : null}
          </span>
        </div>
      </Td>
      <Td>
        <span>{locationLabel(row)}</span>
        {row.tableLabelIsCurrent ? <span className="ml-1 text-[10.5px] text-gink-46">(current label)</span> : null}
      </Td>
      <Td className="whitespace-nowrap">
        <span className="block text-gink">{when(row.closedAt, timezone)}</span>
        <span className="block text-[11.5px] text-gink-46">opened {when(row.openedAt, timezone)}</span>
      </Td>
      <Td align="right">
        {row.invoice?.totalPaise == null ? '—' : formatBillMoney(row.invoice.totalPaise)}
      </Td>
      <Td>
        {row.invoice ? (
          row.invoice.paymentStatus ? (
            <Tag tone={row.invoice.paymentStatus === 'paid' ? 'live' : 'due'}>
              <span className="capitalize">{row.invoice.paymentStatus}</span>
            </Tag>
          ) : (
            <Tag tone="neutral">Unverified snapshot</Tag>
          )
        ) : (
          <Tag tone="neutral">No document</Tag>
        )}
      </Td>
      <Td align="right">
        <span className="font-mono text-[11.5px] text-gink-46">{row.sessionId.slice(0, 8).toUpperCase()}</span>
      </Td>
    </Tr>
  );
}

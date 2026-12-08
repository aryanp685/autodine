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

function when(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? '—'
    : new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

const DOCUMENT_LABEL: Record<'receipt' | 'gst_tax_invoice' | 'bill_of_supply', string> = {
  receipt: 'Receipt',
  gst_tax_invoice: 'Tax invoice',
  bill_of_supply: 'Bill of supply',
};

/** The figures on the strip are counted, never estimated: a receipt with no
 *  readable total is left out of the value rather than counted as zero. */
function summarise(rows: InvoiceHistoryRow[]) {
  const receipts = rows.filter((row) => row.invoice && row.invoice.status === 'issued');
  const value = receipts.reduce((sum, row) => sum + (row.invoice?.totalPaise ?? 0), 0);
  return {
    closed: rows.length,
    issued: receipts.length,
    paid: receipts.filter((row) => row.invoice?.paymentStatus === 'paid').length,
    unpaid: receipts.filter((row) => row.invoice?.paymentStatus === 'unpaid').length,
    voided: rows.filter((row) => row.invoice?.status === 'voided').length,
    missing: rows.filter((row) => !row.invoice).length,
    value,
    valueKnown: receipts.some((row) => row.invoice?.totalPaise != null),
  };
}

export function InvoiceHistoryScreen({ rows, outlet, einvoiceFollowUps }: { rows: InvoiceHistoryRow[]; outlet: OutletBar | null; einvoiceFollowUps?: ReactNode }) {
  const totals = summarise(rows);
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
          <span className="overview-clock-label">In this window</span>
          <strong>{totals.issued} receipt{totals.issued === 1 ? '' : 's'}</strong>
          <span>
            {totals.closed === 0
              ? 'no closed sessions yet'
              : `${totals.paid} paid${totals.unpaid > 0 ? ` · ${totals.unpaid} unpaid` : ''}${totals.missing > 0 ? ` · ${totals.missing} not issued` : ''}`}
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
        <section aria-label="Receipts at a glance" className="ledger-stats">
          <div className="ledger-stat">
            <div className="staff-kpi-row">
              <KpiIcon name="receipt" tone="forest" />
              <div className="staff-kpi-body">
                <span className="ledger-stat-label">Receipts issued</span>
                <strong className="ledger-stat-value">{totals.issued}</strong>
                <span className="ledger-stat-note">
                  of {totals.closed} closed session{totals.closed === 1 ? '' : 's'}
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
                  {totals.valueKnown ? formatBillMoney(totals.value) : '—'}
                </strong>
                <span className="ledger-stat-note">
                  {totals.valueKnown ? 'across issued receipts' : 'no readable totals yet'}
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
                  {totals.unpaid > 0 ? `${totals.unpaid} still unpaid` : 'marked paid in the snapshot'}
                </span>
              </div>
            </div>
            <KpiWave tone="green" variant="c" id="inv-wave-paid" />
          </div>
          <div
            className="ledger-stat"
            data-tone={totals.voided + totals.missing > 0 ? 'due' : undefined}
          >
            <div className="staff-kpi-row">
              <KpiIcon
                name="alert"
                tone={totals.voided + totals.missing > 0 ? 'due' : 'orange'}
              />
              <div className="staff-kpi-body">
                <span className="ledger-stat-label">Needs a look</span>
                <strong className="ledger-stat-value">{totals.voided + totals.missing}</strong>
                <span className="ledger-stat-note">
                  {totals.voided > 0 || totals.missing > 0
                    ? [totals.voided > 0 ? `${totals.voided} voided` : null, totals.missing > 0 ? `${totals.missing} not issued` : null].filter(Boolean).join(' · ')
                    : 'every session has a receipt'}
                </span>
              </div>
            </div>
            <KpiWave tone="orange" variant="d" id="inv-wave-look" />
          </div>
        </section>
      ) : null}

      {einvoiceFollowUps}

      {!rows.length ? (
        <section className="ledger-empty" aria-label="No closed sessions">
          <span className="ledger-empty-mark" aria-hidden="true">
            <StaffIcon name="receipt" size={22} />
          </span>
          <h2>No closed table sessions yet</h2>
          <Link href="/cashier" className="staff-action-forest">
            Open counter billing <span aria-hidden="true">→</span>
          </Link>
        </section>
      ) : (
        <Panel
          title={`${totals.closed} closed session${totals.closed === 1 ? '' : 's'}`}
          meta="Newest first · latest 100"
          className="invoices-ledger"
          bodyClassName=""
        >
          <ul className="divide-y divide-hair sm:hidden">
            {rows.map((row) => {
              const receiptLabel = row.invoice ? row.invoice.number : 'Not issued';
              const voided = row.invoice?.status === 'voided';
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
                            {receiptLabel}
                          </Link>
                        ) : (
                          receiptLabel
                        )}
                      </span>
                      <span className="mt-0.5 block text-[11.5px] text-gink-64">
                        {row.tableLabel ? `Table ${row.tableLabel}` : 'Table'} · {when(row.closedAt)}
                      </span>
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
                      <Tag tone="neutral">No receipt</Tag>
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
                  <Th>Receipt</Th>
                  <Th>Table</Th>
                  <Th>Closed</Th>
                  <Th align="right">Final total</Th>
                  <Th>Payment</Th>
                  <Th align="right">Session</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => <HistoryRow key={row.sessionId} row={row} />)}
              </tbody>
            </table>
          </TableWrap>
          </div>
        </Panel>
      )}
      </OpsSurface>
    </OwnerPage>
  );
}

function HistoryRow({ row }: { row: InvoiceHistoryRow }) {
  const receiptLabel = row.invoice ? row.invoice.number : 'Not issued';
  const voided = row.invoice?.status === 'voided';
  return (
    <Tr className={voided ? 'bg-paper-deep' : undefined}>
      <Td>
        <div className="flex flex-col gap-1">
          <span className={voided ? 'font-medium line-through decoration-hair-strong' : 'font-medium'}>
            {row.invoice ? (
              <Link className="underline decoration-hair-strong underline-offset-2 hover:text-gink" href={`/invoice/${row.invoice.id}`}>
                {receiptLabel}
              </Link>
            ) : receiptLabel}
          </span>
          <span className="flex flex-wrap items-center gap-1.5">
            {row.invoice ? (
              <span className="text-[11.5px] text-gink-46">{DOCUMENT_LABEL[row.invoice.documentType]}</span>
            ) : null}
            {voided ? <Tag tone="failed">Voided</Tag> : null}
            {row.invoice?.irpStatus === 'pending' ? <Tag tone="due">IRN pending</Tag> : null}
          </span>
        </div>
      </Td>
      <Td>{row.tableLabel ? `Table ${row.tableLabel}` : 'Table (label unavailable)'}</Td>
      <Td className="whitespace-nowrap">
        <span className="block text-gink">{when(row.closedAt)}</span>
        <span className="block text-[11.5px] text-gink-46">opened {when(row.openedAt)}</span>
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
          <Tag tone="neutral">No receipt</Tag>
        )}
      </Td>
      <Td align="right">
        <span className="font-mono text-[11.5px] text-gink-46">{row.sessionId.slice(0, 8).toUpperCase()}</span>
      </Td>
    </Tr>
  );
}

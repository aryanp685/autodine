import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { InvoiceHistoryScreen } from './InvoiceHistoryScreen';

const row = {
  sessionId: 'a3f2ee50-284a-4e56-b751-8abf2e1ac2cf',
  tableLabel: 'T-4',
  tableLabelIsCurrent: false,
  channel: 'dine_in' as const,
  openedAt: '2026-10-28T10:00:00.000Z',
  closedAt: '2026-10-28T10:30:00.000Z',
  invoice: {
    id: '9c5fbf7d-b990-45d3-88c1-27690f8cd736',
    number: 'AD/26-27/00042',
    status: 'issued' as const,
    issuedAt: '2026-10-28T10:31:00.000Z',
    totalPaise: 12500,
    paymentStatus: 'paid' as const,
    documentType: 'receipt' as const,
    irpStatus: 'not_required' as const,
    supersedesInvoiceId: null,
  },
};

describe('InvoiceHistoryScreen', () => {
  it('links the immutable receipt and shows closed-session and payment details', () => {
    const html = renderToStaticMarkup(<InvoiceHistoryScreen rows={[row]} outlet={null} />);
    expect(html).toContain('Invoice history');
    expect(html).toContain('Table T-4');
    expect(html).toContain('AD/26-27/00042');
    expect(html).toContain('href="/invoice/9c5fbf7d-b990-45d3-88c1-27690f8cd736"');
    expect(html).toContain('paid');
    expect(html).toContain('T-4');
  });

  it('keeps closed sessions visible when receipt issuance was blocked', () => {
    const html = renderToStaticMarkup(
      <InvoiceHistoryScreen rows={[{ ...row, invoice: null }]} outlet={null} />,
    );
    expect(html).toContain('Document not issued');
    expect(html).toContain('Table T-4');
    expect(html).not.toContain('href="/invoice/');
  });

  it('renders a clear empty state', () => {
    const html = renderToStaticMarkup(<InvoiceHistoryScreen rows={[]} outlet={null} />);
    expect(html).toContain('No closed table sessions yet');
  });

  it('summarises the window from the receipts alone, not from closed sessions', () => {
    const voided = {
      ...row,
      sessionId: 'b3f2ee50-284a-4e56-b751-8abf2e1ac2ce',
      invoice: { ...row.invoice, id: 'void-1', number: 'AD/26-27/00043', status: 'voided' as const, totalPaise: 9900 },
    };
    const missing = { ...row, sessionId: 'c3f2ee50-284a-4e56-b751-8abf2e1ac2cd', invoice: null };
    const unpaid = {
      ...row,
      sessionId: 'd3f2ee50-284a-4e56-b751-8abf2e1ac2cc',
      invoice: { ...row.invoice, id: 'due-1', number: 'AD/26-27/00044', paymentStatus: 'unpaid' as const },
    };
    const html = renderToStaticMarkup(<InvoiceHistoryScreen rows={[row, unpaid, voided, missing]} outlet={null} />);
    // Two issued receipts (₹125 + ₹125) out of four closed sessions; the voided
    // ₹99 and the session with no receipt are excluded from the issued value.
    expect(html).toContain('₹250');
    expect(html).toContain('of 4 closed sessions');
    expect(html).toContain('1 unpaid');
    expect(html).toContain('1 not issued · 1 voided');
    expect(html).toContain('Needs review');
  });

  it('withholds the issued-value KPI when even one issued total is unreadable', () => {
    const unreadable = {
      ...row,
      sessionId: 'e3f2ee50-284a-4e56-b751-8abf2e1ac2cb',
      invoice: { ...row.invoice, id: 'unknown-total', number: 'AD/26-27/00047', totalPaise: null },
    };
    const html = renderToStaticMarkup(<InvoiceHistoryScreen rows={[row, unreadable]} outlet={null} />);
    const valueCard = html.split('Issued value')[1]?.split('Settled')[0] ?? '';
    expect(valueCard).toContain('—</strong>');
    expect(valueCard).toContain('1 total unreadable · amount withheld');
    expect(valueCard).not.toContain('₹125.00');
  });

  it('does not call unknown payment snapshots settled', () => {
    const unverified = {
      ...row,
      sessionId: 'f3f2ee50-284a-4e56-b751-8abf2e1ac2ca',
      invoice: { ...row.invoice, id: 'unverified-payment', paymentStatus: null },
    };
    const html = renderToStaticMarkup(<InvoiceHistoryScreen rows={[row, unverified]} outlet={null} />);
    expect(html).toContain('1 status unavailable');
    expect(html).not.toContain('all issued documents marked paid in snapshot');
  });

  it('labels delivery separately from a table and warns when a live label is not historical', () => {
    const delivery = { ...row, channel: 'delivery' as const, tableLabel: 'Delivery', tableLabelIsCurrent: true };
    const html = renderToStaticMarkup(<InvoiceHistoryScreen rows={[delivery]} outlet={null} />);
    expect(html).toContain('Delivery · current label');
    expect(html).not.toContain('Table Delivery');
  });

  it('provides stable links to older and newer history pages', () => {
    const html = renderToStaticMarkup(
      <InvoiceHistoryScreen rows={[row]} outlet={null} page={2} pageSize={50} totalSessions={127} />,
    );
    expect(html).toContain('Page 2 of 3');
    expect(html).toContain('href="/dashboard/invoices?page=1"');
    expect(html).toContain('href="/dashboard/invoices?page=3"');
    expect(html).toContain('Older →');
    expect(html).toContain('← Newer');
  });

  it('keeps a voided receipt readable — a tint, never whole-row opacity', () => {
    const voided = {
      ...row,
      invoice: { ...row.invoice, id: 'void-2', number: 'AD/26-27/00046', status: 'voided' as const },
    };
    const html = renderToStaticMarkup(<InvoiceHistoryScreen rows={[voided]} outlet={null} />);
    // Dimming the row also dimmed its 11.5px captions to ~2-3.5:1; the state
    // cue is the tint plus the line-through and the Voided tag.
    expect(html).toContain('bg-paper-deep');
    expect(html).not.toContain('opacity-60');
    expect(html).toContain('Voided');
  });

  it('names the document type on every issued receipt and links the empty state forward', () => {
    const taxInvoice = {
      ...row,
      invoice: { ...row.invoice, id: 'tax-1', number: 'AD/26-27/00045', documentType: 'gst_tax_invoice' as const, irpStatus: 'pending' as const },
    };
    const html = renderToStaticMarkup(<InvoiceHistoryScreen rows={[taxInvoice]} outlet={null} />);
    expect(html).toContain('Tax invoice');
    expect(html).toContain('IRN pending');
    const empty = renderToStaticMarkup(<InvoiceHistoryScreen rows={[]} outlet={null} />);
    expect(empty).toContain('href="/cashier"');
  });
});

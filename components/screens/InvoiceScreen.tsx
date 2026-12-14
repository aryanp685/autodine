'use client';

import Link from 'next/link';
import { flushSync } from 'react-dom';
import { useState } from 'react';
import { createInvoiceShareLinkAction, revokeInvoiceShareLinkAction } from '@/app/(staff)/dashboard/share-actions';
import { recordInvoiceReprintAction } from '@/app/(staff)/dashboard/invoice-print-actions';
import { EinvoiceAttemptButton } from '@/components/screens/EinvoiceAttemptButton';
import { btn } from '@/components/owner/chrome';
import { formatBillMoney, paymentMethodLabel, whatsAppLink } from '@/lib/bill';
import { buildReceiptMessage, invoiceCopyBlockReason } from '@/lib/invoice';
import {
  DEFAULT_BRIDGE_URL,
  PRINT_BRIDGE_STORAGE_KEY,
  buildThermalPrintJob,
  getConfiguredPrintBridgeUrl,
  readLocalBridgeConfig,
  sendToLocalPrintBridge,
} from '@/lib/print-bridge';
import type { ReceiptData } from '@/lib/db/invoice';

type Layout = 'a4' | '58mm' | '80mm';

const PAGE: Record<Layout, { size: string; margin: string; label: string }> = {
  a4: { size: 'A4', margin: '12mm', label: 'A4' },
  '58mm': { size: 'auto', margin: '0', label: '58 mm' },
  '80mm': { size: 'auto', margin: '0', label: '80 mm' },
};

export function InvoiceScreen({ invoice, shared = false, staffRole }: { invoice: ReceiptData; shared?: boolean; staffRole?: string }) {
  const [layout, setLayout] = useState<Layout>('a4');
  const [shareLinks, setShareLinks] = useState(invoice.shareLinks ?? []);
  const [createdLink, setCreatedLink] = useState<{ id: string; href: string; expiresAt: string } | null>(null);
  const [shareSheetOpen, setShareSheetOpen] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [shareBusy, setShareBusy] = useState(false);
  const [shareMessage, setShareMessage] = useState('');
  const [printCount, setPrintCount] = useState<number>(invoice.printCount ?? 0);
  const [printBusy, setPrintBusy] = useState(false);
  const [bridgeUrl, setBridgeUrl] = useState<string>(() => getConfiguredPrintBridgeUrl() ?? '');
  const [showBridgeConfig, setShowBridgeConfig] = useState(false);
  const [printNotice, setPrintNotice] = useState('');
  const page = PAGE[layout];
  const isDuplicate = printCount > 1;
  const shareText = buildReceiptMessage(invoice);
  const paid = invoice.totals.paymentStatus === 'paid';
  const paymentStatusLabel = paid ? 'Paid' : invoice.totals.paymentStatus === 'unpaid' ? 'Unpaid' : 'Unverified';
  const docType = invoice.documentType;
  const gstDoc = docType !== 'receipt';
  const docTitle = docType === 'gst_tax_invoice' ? 'Tax invoice' : docType === 'bill_of_supply' ? 'Bill of supply' : 'Receipt';
  const copyBlockReason = invoiceCopyBlockReason(invoice);
  const canPrint = !copyBlockReason && (shared || staffRole == null || ['owner', 'manager', 'cashier'].includes(staffRole));
  const canCreateShareLink = !shared && !copyBlockReason && (staffRole == null || ['owner', 'manager', 'cashier'].includes(staffRole));
  const pct = (bps: number) => (bps / 100).toFixed(bps % 100 === 0 ? 0 : 2);

  async function openShareSheet() {
    if (copyBlockReason) {
      setShareMessage(copyBlockReason);
      return;
    }
    setShareCopied(false);
    setShareSheetOpen(true);
    if (canCreateShareLink && !createdLink && !shareBusy) {
      await createSecureLink({ copyToClipboard: false });
    }
  }

  async function createSecureLink(options: { copyToClipboard?: boolean } = {}) {
    if (shareBusy) return;
    if (!canCreateShareLink) {
      setShareMessage(copyBlockReason || 'This account cannot create a receipt link.');
      return;
    }
    setShareBusy(true);
    setShareMessage('');
    try {
      const result = await createInvoiceShareLinkAction(invoice.id);
      if (!result.ok || !result.path || !result.expiresAt) {
        setShareMessage(result.ok ? 'The link could not be verified.' : result.error);
        return;
      }
      const href = `${window.location.origin}${result.path}`;
      setCreatedLink({ id: result.id, href, expiresAt: result.expiresAt });
      setShareLinks((current) => [{
        id: result.id,
        createdAt: new Date().toISOString(),
        expiresAt: result.expiresAt!,
        revokedAt: null,
        lastAccessedAt: null,
        accessCount: 0,
      }, ...current]);
      if (options.copyToClipboard !== false) {
        try {
          await navigator.clipboard.writeText(href);
          setShareMessage('Secure receipt link copied. It expires in 24 hours.');
        } catch {
          setShareMessage('Secure link created. Copy it from the field below; it expires in 24 hours.');
        }
      }
    } catch (error) {
      setShareMessage(error instanceof Error ? `Could not create the link: ${error.message}` : 'Could not create the receipt link. Try again.');
    } finally {
      setShareBusy(false);
    }
  }

  async function revokeLink(id: string) {
    if (shareBusy) return;
    setShareBusy(true);
    setShareMessage('');
    try {
      const result = await revokeInvoiceShareLinkAction(id);
      if (!result.ok) {
        setShareMessage(result.error);
        return;
      }
      const revokedAt = new Date().toISOString();
      setShareLinks((current) => current.map((link) => link.id === id ? { ...link, revokedAt } : link));
      if (createdLink?.id === id) setCreatedLink(null);
      setShareMessage('Receipt link revoked.');
    } catch (error) {
      setShareMessage(error instanceof Error ? `Could not revoke the link: ${error.message}` : 'Could not revoke the receipt link. Try again.');
    } finally {
      setShareBusy(false);
    }
  }

  const activeShareUrl = createdLink?.href ?? (shared && typeof window !== 'undefined' ? window.location.href : '');
  const fullShareMessage = activeShareUrl ? `${shareText}\n\nView bill: ${activeShareUrl}` : shareText;

  async function copyShareUrl() {
    if (copyBlockReason) {
      setShareMessage(copyBlockReason);
      return;
    }
    const textToCopy = activeShareUrl || fullShareMessage;
    try {
      await navigator.clipboard.writeText(textToCopy);
      setShareCopied(true);
      setShareMessage(activeShareUrl ? 'Receipt link copied.' : 'Receipt summary copied.');
    } catch {
      setShareMessage(activeShareUrl ? 'Clipboard is unavailable. Copy the link from the field above.' : 'Clipboard is unavailable. Select and copy the receipt summary.');
    }
  }

  async function copyCreatedLink(href: string) {
    if (copyBlockReason) {
      setShareMessage(copyBlockReason);
      return;
    }
    try {
      await navigator.clipboard.writeText(href);
      setShareMessage('Secure receipt link copied.');
    } catch {
      setShareMessage('Clipboard is unavailable. Select and copy the link from the field.');
    }
  }

  function triggerNativeShare() {
    if (copyBlockReason) {
      setShareMessage(copyBlockReason);
      return;
    }
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      void navigator
        .share({
          title: `${docTitle} ${invoice.number}`,
          text: shareText,
          ...(activeShareUrl ? { url: activeShareUrl } : {}),
        })
        .catch(() => {});
    }
  }

  async function handlePrint() {
    if (printBusy) return;
    if (!canPrint) {
      setPrintNotice(copyBlockReason || 'This account cannot print this invoice.');
      return;
    }
    setPrintNotice('');
    setPrintBusy(true);
    try {
      if (!shared) {
        const result = await recordInvoiceReprintAction(invoice.id, layout);
        if (!result.ok) {
          setPrintNotice(`Print was not started because the copy could not be audited: ${result.error}`);
          return;
        }
        flushSync(() => setPrintCount(result.copyNumber));
      }
      window.print();
    } catch (error) {
      setPrintNotice(error instanceof Error ? `Could not prepare this print: ${error.message}` : 'Could not prepare this print. Try again.');
    } finally {
      setPrintBusy(false);
    }
  }

  async function handleThermalBridge() {
    if (printBusy) return;
    if (!canPrint) {
      setPrintNotice(copyBlockReason || 'This account cannot print this invoice.');
      return;
    }
    setPrintNotice('');
    setPrintBusy(true);
    try {
      const widthMm: 58 | 80 = layout === '58mm' ? 58 : 80;
      const savedUrl = bridgeUrl.trim();
      if (savedUrl && typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(PRINT_BRIDGE_STORAGE_KEY, savedUrl);
        } catch {
          // Ignore storage errors in private mode.
        }
      }
      let nextCopy = printCount;
      if (!shared) {
        const result = await recordInvoiceReprintAction(invoice.id, 'escpos');
        if (!result.ok) {
          setPrintNotice(`Bridge print was not started because the copy could not be audited: ${result.error}`);
          return;
        }
        nextCopy = result.copyNumber;
        setPrintCount(result.copyNumber);
      }
      const cfg = readLocalBridgeConfig();
      const targetUrl = savedUrl || cfg.url || DEFAULT_BRIDGE_URL;
      const job = buildThermalPrintJob(invoice, {
        widthMm,
        copyNumber: Math.max(1, nextCopy),
        printerTarget: cfg.preferredPrinterName
          ? { printerName: cfg.preferredPrinterName, bridgePrinterName: cfg.preferredPrinterName, connectionType: 'windows_bridge' }
          : undefined,
      });
      const result = await sendToLocalPrintBridge(job, {
        endpoint: targetUrl,
        token: cfg.token,
      });
      setPrintNotice(result.ok
        ? result.message
        : `Bridge print failed; this attempt remains in the copy log as #${Math.max(1, nextCopy)}. ${result.error}`);
    } catch (error) {
      setPrintNotice(error instanceof Error ? `Could not send the thermal copy: ${error.message}` : 'Could not send the thermal copy. Try again.');
    } finally {
      setPrintBusy(false);
    }
  }

  const layoutClass = layout === 'a4'
    ? 'max-w-[760px] p-6'
    : layout === '58mm'
      ? 'max-w-[58mm] p-3 text-[10px]'
      : 'max-w-[80mm] p-3 text-[11.5px]';

  return (
    <div data-surface="owner" className="min-h-dvh bg-paper-deep text-gink antialiased">
      <style>{`
        [data-thermal] { overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
        [data-thermal] header { display: block; text-align: center; }
        [data-thermal] header > div:last-child { margin-top: 2mm; text-align: center; }
        [data-thermal] [data-totals] { break-inside: avoid; font-size: 11.5px; }
        [data-thermal] [data-totals] > div { gap: 1mm; padding-block: 1mm; }
        [data-thermal] [data-totals] > div > span:last-child { flex-shrink: 0; }
        @media print {
          @page { size: ${page.size}; margin: ${page.margin}; }
          [data-thermal][data-layout="58mm"] { max-width: 48mm; }
          [data-thermal][data-layout="80mm"] { max-width: 72mm; }
          [data-thermal], [data-thermal] * { color: black !important; border-color: black; background: white; }
        }
      `}</style>
      <div className="sticky top-0 z-10 border-b border-hair bg-paper px-4 py-3 print:hidden">
        <div className="mx-auto flex max-w-[820px] flex-wrap items-center justify-between gap-3">
          <Link href="/dashboard" className={`${btn('quiet', 'sm')} -ml-2`}>
            ← Dashboard
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-[11.5px] text-gink-64">
              Layout
              <select
                aria-label="Receipt print layout"
                value={layout}
                onChange={(event) => setLayout(event.target.value as Layout)}
                className="rounded border border-hair bg-card px-2 py-1.5 text-gink"
              >
                {Object.entries(PAGE).map(([value, choice]) => (
                  <option key={value} value={value}>{choice.label}</option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className={btn('ghost', 'sm')}
              onClick={() => void openShareSheet()}
              disabled={Boolean(copyBlockReason)}
              title={copyBlockReason || 'Share a secure receipt link or a formatted bill summary.'}
            >
              Share receipt
            </button>
            {!shared ? (
              <button
                type="button"
                className={btn('ghost', 'sm')}
                onClick={() => void createSecureLink()}
                disabled={shareBusy || !canCreateShareLink}
                title={copyBlockReason || 'Create a revocable receipt link that expires in 24 hours.'}
              >
                {shareBusy ? 'Working…' : 'Create 24-hour link'}
              </button>
            ) : null}
            {!shared && gstDoc && invoice.status === 'issued' && (staffRole === 'owner' || staffRole === 'manager') ? (
              <Link href="/dashboard/invoices#credit-debit-notes" className={btn('ghost', 'sm')}>
                Credit / Debit note
              </Link>
            ) : null}
            {!shared && (staffRole === 'owner' || staffRole === 'manager') ? (
              <EinvoiceAttemptButton invoiceId={invoice.id} irpStatus={invoice.irpStatus} />
            ) : null}
            {!shared ? (
              <button
                type="button"
                className={btn('ghost', 'sm')}
                onClick={() => setShowBridgeConfig((prev) => !prev)}
                disabled={!canPrint}
                title={copyBlockReason || 'Configure a local ESC/POS print bridge.'}
              >
                ESC/POS bridge
              </button>
            ) : null}
            <button
              type="button"
              className={btn('solid', 'sm')}
              disabled={printBusy || !canPrint}
              title={copyBlockReason || 'Print the issued document or save it as PDF.'}
              onClick={() => void handlePrint()}
            >
              {printBusy ? 'Preparing…' : 'Print / Save PDF'}
            </button>
          </div>
        </div>
        {!shared && showBridgeConfig ? (
          <div className="mx-auto mt-2.5 flex max-w-[820px] flex-wrap items-center gap-2 border-t border-hair pt-2.5 text-[11.5px]">
            <input
              type="url"
              aria-label="ESC/POS Print Bridge URL"
              value={bridgeUrl}
              onChange={(e) => setBridgeUrl(e.target.value)}
              placeholder="Local Print Bridge URL (optional)"
              className="min-w-[220px] flex-1 rounded border border-hair bg-card px-2.5 py-1 text-gink"
            />
            <button
              type="button"
              className={btn('ghost', 'sm')}
              disabled={printBusy}
              onClick={() => void handleThermalBridge()}
            >
              Send {layout === '58mm' ? '58 mm' : '80 mm'} ESC/POS
            </button>
          </div>
        ) : null}
        {printNotice ? (
          <p role="status" className="mx-auto mt-2 max-w-[820px] text-[11.5px] text-gink-64">
            {printNotice}
          </p>
        ) : null}
        {copyBlockReason ? (
          <p role="note" className="mx-auto mt-2 max-w-[820px] text-[11.5px] font-medium text-[var(--p-due)]">
            {copyBlockReason}
          </p>
        ) : null}
      </div>

      <main className="mx-auto w-full max-w-[820px] px-4 py-6 sm:px-6 print:max-w-none print:p-0">
        <article
          data-invoice-sheet
          data-layout={layout}
          data-thermal={layout === 'a4' ? undefined : ''}
          className={`mx-auto rounded-[14px] border border-hair bg-card shadow-[0_10px_36px_rgba(30,31,24,.06)] print:rounded-none print:border-0 print:p-0 print:shadow-none ${layoutClass}`}
        >
          {invoice.irpStatus === 'pending' ? (
            <div className="mb-5 border-2 border-[var(--p-due)] px-3 py-2 text-center text-[12.5px] font-semibold text-[var(--p-due)] uppercase">
              IRN pending — not a final tax invoice until the IRP validates this document
            </div>
          ) : null}
          {invoice.irpStatus === 'failed' ? (
            <div className="mb-5 border-2 border-[var(--p-due)] px-3 py-2 text-center text-[12.5px] font-semibold text-[var(--p-due)] uppercase">
              e-Invoice failed — treat as pending and do not supply a copy until resolved
            </div>
          ) : null}
          {invoice.irpStatus === 'cancelled' ? (
            <div className="mb-5 border-2 border-[var(--alert)] px-3 py-2 text-center text-[12.5px] font-semibold text-[var(--alert)] uppercase">
              e-Invoice IRN cancelled {invoice.irpCancelledAt ? `(${invoice.irpCancelledAt})` : ''}
              {invoice.irpCancelReason ? ` — ${invoice.irpCancelReason}` : ''}
            </div>
          ) : null}
          {invoice.irpStatus === 'unknown' ? (
            <div className="mb-5 border-2 border-[var(--p-due)] px-3 py-2 text-center text-[12.5px] font-semibold text-[var(--p-due)] uppercase">
              e-Invoice status unavailable — verify the record before treating this tax invoice as final
            </div>
          ) : null}
          {invoice.status === 'voided' ? (
            <div className="mb-5 border-2 border-[var(--alert)] px-3 py-2 text-center text-[13px] font-bold tracking-[0.18em] text-[var(--alert)] uppercase">
              VOID — {invoice.voidReason}
            </div>
          ) : null}
          {isDuplicate ? (
            <div
              data-invoice-duplicate
              className="mb-4 border border-hair-strong bg-paper-deep px-3 py-1.5 text-center text-[11.5px] font-bold tracking-[0.16em] text-gink uppercase"
            >
              DUPLICATE COPY #{printCount}
            </div>
          ) : null}

          <header className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              {invoice.seller.logoUrl ? (
                <img src={invoice.seller.logoUrl} alt={`${invoice.seller.name} logo`} className="mb-3 max-h-14 max-w-28 object-contain print:max-h-12" />
              ) : null}
              <h1 className="text-[20px] leading-tight font-semibold tracking-[-0.02em] print:text-[18px]">
                {invoice.seller.name}
              </h1>
              <p className="mt-1 max-w-[38ch] whitespace-pre-line text-[12.5px] leading-[1.45] text-gink-64 print:text-[10px]">
                {invoice.seller.address}
              </p>
              {invoice.seller.phone ? (
                <p className="mt-1 text-[11.5px] text-gink-64">Phone {invoice.seller.phone}</p>
              ) : null}
              {invoice.seller.fssaiNumber ? (
                <p className="mt-0.5 text-[11.5px] text-gink-64 tabular-nums">
                  FSSAI Lic. No. {invoice.seller.fssaiNumber}
                </p>
              ) : null}
              {gstDoc && invoice.seller.gstin ? (
                <div className="mt-1.5 text-[11.5px] leading-[1.5] text-gink-64">
                  {invoice.seller.legalName && invoice.seller.legalName !== invoice.seller.name ? (
                    <p className="font-medium text-gink">{invoice.seller.legalName}</p>
                  ) : null}
                  <p>GSTIN <span className="font-mono">{invoice.seller.gstin}</span></p>
                  {invoice.seller.stateCode ? <p>State code {invoice.seller.stateCode}</p> : null}
                </div>
              ) : null}
              <p className="mt-2 text-[10px] font-semibold tracking-[0.08em] uppercase">
                {docType === 'gst_tax_invoice'
                  ? 'Tax invoice'
                  : docType === 'bill_of_supply'
                    ? 'Bill of supply'
                    : 'Receipt · Not a GST tax invoice'}
              </p>
            </div>
            <div className="shrink-0 text-right">
              <p className="text-[10px] font-semibold tracking-[0.12em] text-gink-46 uppercase">{docTitle} no.</p>
              <p className="mt-1 font-mono text-[13.5px] font-semibold tabular-nums">{invoice.number}</p>
              <p className="mt-2 text-[11.5px] text-gink-64">{invoice.issuedAt}</p>
              <p className="mt-1 text-[11.5px] text-gink-64">
                {invoice.tableLabel
                  ? invoice.seller.orderChannel === 'takeaway' || invoice.seller.orderChannel === 'delivery'
                    ? invoice.tableLabel
                    : `Table ${invoice.tableLabel}`
                  : 'Table'}
              </p>
              <p className="mt-1 text-[10px] text-gink-46">Session {invoice.sessionReference.slice(0, 8).toUpperCase()}</p>
            </div>
          </header>

          {invoice.recipient ? (
            <section aria-label="Buyer details" className="mt-4 border border-hair px-3 py-2 text-[11.5px] leading-[1.5] text-gink-64 break-inside-avoid">
              <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-gink-46">Bill to (buyer)</p>
              <p className="mt-0.5 font-medium text-gink">{invoice.recipient.name}</p>
              <p>GSTIN <span className="font-mono">{invoice.recipient.gstin}</span> · State code {invoice.recipient.stateCode}</p>
              {invoice.recipient.address ? <p className="whitespace-pre-line">{invoice.recipient.address}</p> : null}
              {invoice.recipient.email ? <p>{invoice.recipient.email}</p> : null}
            </section>
          ) : null}

          {layout === 'a4' ? (
            <div className="mt-5 overflow-hidden border-y border-hair">
              <table className="w-full border-collapse text-[11.5px] print:text-[10px]">
                <thead>
                  <tr className="text-[10px] font-semibold tracking-[0.08em] text-gink-46 uppercase">
                    <th className="py-2 text-left">Qty</th>
                    <th className="py-2 text-left">Item / ticket</th>
                    <th className="py-2 text-right">Rate</th>
                    <th className="py-2 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {invoice.lines.map((line) => (
                    <tr key={line.id} className="border-t border-hair align-top">
                      <td className="py-2 tabular-nums">{line.quantity}</td>
                      <td className="py-2 pr-2">
                        <div className="font-medium">{line.itemName}</div>
                        {(line.variant || line.addons.length) ? (
                          <div className="mt-0.5 text-[10px] text-gink-64">
                            {[line.variant, ...line.addons].filter(Boolean).join(' · ')}
                          </div>
                        ) : null}
                        <div className="mt-0.5 text-[10px] text-gink-46">Ticket {line.ticketCode}</div>
                      </td>
                      <td className="py-2 text-right tabular-nums">{formatBillMoney(line.unitPricePaise)}</td>
                      <td className="py-2 text-right tabular-nums">{formatBillMoney(line.amountPaise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <section aria-label="Receipt items" className="mt-3 border-y border-dashed">
              <div className="flex justify-between py-1 text-[10px] font-bold uppercase tracking-wide">
                <span>Item / Qty × Rate</span><span>Amount</span>
              </div>
              <ol>
                {invoice.lines.map((line) => (
                  <li key={line.id} className="break-inside-avoid border-t border-dashed py-1.5">
                    <p className="text-[12.5px] font-semibold">{line.itemName}</p>
                    {(line.variant || line.addons.length) ? (
                      <p>{[line.variant, ...line.addons].filter(Boolean).join(' · ')}</p>
                    ) : null}
                    <p>Ticket {line.ticketCode}</p>
                    <div className="flex flex-wrap justify-between gap-x-1 text-[11.5px]">
                      <span>{line.quantity} × {formatBillMoney(line.unitPricePaise)}</span>
                      <strong className="ml-auto">{formatBillMoney(line.amountPaise)}</strong>
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          )}

          <section data-totals className="ml-auto mt-4 w-full max-w-[310px] text-[11.5px] print:text-[10px]">
            <Summary
              label={docType === 'gst_tax_invoice' ? 'Items total (GST-incl.)' : 'Subtotal'}
              value={formatBillMoney(invoice.totals.subtotalPaise)}
            />
            {invoice.totals.ticketDiscountPaise > 0 ? (
              <Summary label="Ticket discounts (as recorded)" value={`−${formatBillMoney(invoice.totals.ticketDiscountPaise)}`} />
            ) : null}
            {invoice.totals.billDiscountPaise > 0 ? (
              <Summary label="Bill discount" value={`−${formatBillMoney(invoice.totals.billDiscountPaise)}`} />
            ) : null}
            {(invoice.totals.serviceChargePaise ?? 0) > 0 ? (
              <Summary label="Service charge" value={formatBillMoney(invoice.totals.serviceChargePaise ?? 0)} />
            ) : null}
            {(invoice.totals.packagingChargePaise ?? 0) > 0 ? (
              <Summary label="Packaging charge" value={formatBillMoney(invoice.totals.packagingChargePaise ?? 0)} />
            ) : null}
            {(invoice.totals.deliveryChargePaise ?? 0) > 0 ? (
              <Summary label="Delivery charge" value={formatBillMoney(invoice.totals.deliveryChargePaise ?? 0)} />
            ) : null}
            {invoice.totals.otherChargesPaise > 0 &&
            (invoice.totals.serviceChargePaise ?? 0) === 0 &&
            (invoice.totals.packagingChargePaise ?? 0) === 0 &&
            (invoice.totals.deliveryChargePaise ?? 0) === 0 ? (
              <Summary label="Other charges" value={formatBillMoney(invoice.totals.otherChargesPaise)} />
            ) : null}
            {docType === 'gst_tax_invoice' && invoice.gst ? (
              <>
                {(invoice.totals.ticketDiscountPaise > 0 ||
                  invoice.totals.billDiscountPaise > 0 ||
                  (invoice.totals.serviceChargePaise ?? 0) > 0 ||
                  (invoice.totals.packagingChargePaise ?? 0) > 0 ||
                  (invoice.totals.deliveryChargePaise ?? 0) > 0 ||
                  invoice.totals.otherChargesPaise > 0) ? (
                  <Summary
                    label="Net bill (incl. GST)"
                    value={formatBillMoney(invoice.gst.taxablePaise + invoice.totals.taxPaise)}
                  />
                ) : null}
                <div className="mt-1 border-t border-hair pt-1">
                  <Summary label="Taxable value (excl. GST)" value={formatBillMoney(invoice.gst.taxablePaise)} />
                  {invoice.gst.igstPaise > 0 ? (
                    <Summary label={`IGST @ ${pct(invoice.gst.rateBps)}%`} value={formatBillMoney(invoice.gst.igstPaise)} />
                  ) : (
                    <>
                      <Summary label={`CGST @ ${pct(invoice.gst.cgstBps)}%`} value={formatBillMoney(invoice.gst.cgstPaise)} />
                      <Summary label={`SGST @ ${pct(invoice.gst.sgstBps)}%`} value={formatBillMoney(invoice.gst.sgstPaise)} />
                    </>
                  )}
                  <Summary label="Total tax" value={formatBillMoney(invoice.totals.taxPaise)} />
                </div>
              </>
            ) : docType === 'bill_of_supply' ? (
              <>
                <div className="mt-1 border-t border-hair pt-1">
                  <Summary label="Taxable value" value={formatBillMoney(invoice.gst?.taxablePaise ?? invoice.totals.subtotalPaise)} />
                </div>
                {invoice.gst?.notice ? (
                  <p className="mt-2 text-[10px] font-semibold leading-[1.5] text-gink-64 uppercase">{invoice.gst.notice}</p>
                ) : null}
              </>
            ) : (
              <>
                {invoice.totals.taxPaise > 0 ? (
                  <Summary label="Tax amount (from ticket records)" value={formatBillMoney(invoice.totals.taxPaise)} />
                ) : null}
              </>
            )}
            {(invoice.totals.roundOffPaise ?? 0) !== 0 ? (
              <Summary
                label="Round-off"
                value={`${(invoice.totals.roundOffPaise ?? 0) > 0 ? '+' : '−'}${formatBillMoney(Math.abs(invoice.totals.roundOffPaise ?? 0))}`}
              />
            ) : null}
            <div className="mt-1 flex justify-between gap-3 border-t border-gink py-2 font-semibold">
              <span>Total payable</span>
              <span data-invoice-total className="tabular-nums">{formatBillMoney(invoice.totals.totalPaise)}</span>
            </div>
            <Summary label="Amount paid" value={formatBillMoney(invoice.totals.paidPaise)} />
            <Summary label="Outstanding" value={formatBillMoney(invoice.totals.outstandingPaise)} />
            <p className="mt-2 text-right text-[10px] font-semibold uppercase">
              Payment status: {paymentStatusLabel}
            </p>
          </section>

          <footer className="mt-5 border-t border-hair pt-3 text-[10px] text-gink-64">
            {docType === 'gst_tax_invoice' && invoice.gst ? (
              <>
                <p>Place of supply: {invoice.gst.placeOfSupplyStateCode ?? '—'} · {invoice.gst.interState ? 'IGST (inter-State)' : 'CGST + SGST (intra-State)'} · GSTIN {invoice.seller.gstin}</p>
                {invoice.gst.profileNotification ? <p className="mt-1">{invoice.gst.profileNotification}</p> : null}
                {invoice.irpStatus === 'generated' && invoice.irn ? (
                  <div className="mt-2 rounded border border-hair bg-paper p-2.5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="font-semibold text-gink">e-Invoice Registered</p>
                        <p>IRN: <span className="font-mono break-all text-gink">{invoice.irn}</span></p>
                        {invoice.ackNo ? (
                          <p>
                            Ack No: <span className="font-mono">{invoice.ackNo}</span>
                            {invoice.ackDate ? ` · Ack Date: ${invoice.ackDate}` : ''}
                          </p>
                        ) : null}
                      </div>
                      {invoice.signedQrSvg ? (
                        <div className="shrink-0 text-center" data-einvoice-qr>
                          <div className="rounded border border-hair bg-white p-1">
                            <span
                              className="block [&>svg]:block [&>svg]:size-full"
                              style={{ width: 92, height: 92 }}
                              dangerouslySetInnerHTML={{ __html: invoice.signedQrSvg }}
                            />
                          </div>
                          <p className="mt-1 text-[10px] uppercase tracking-[0.06em] text-gink-64">Signed QR</p>
                        </div>
                      ) : null}
                    </div>
                    <p className="mt-2 text-[10px] leading-[1.4] text-gink-64" data-einvoice-proof-note>
                      QR fields match this invoice. AutoDine does not cryptographically verify the IRP signature; verify with an official IRP/GST utility.
                    </p>
                  </div>
                ) : (
                  <p className="mt-1">
                    {invoice.irpStatus === 'not_required' && !invoice.irn
                      ? 'No IRN is required or recorded for this document.'
                      : invoice.irpStatus === 'pending'
                        ? 'IRN pending; this is not yet a final e-Invoice.'
                        : invoice.irpStatus === 'failed'
                          ? 'The e-Invoice attempt failed; resolve the issue before treating this as final.'
                          : invoice.irpStatus === 'cancelled'
                            ? 'The IRN was cancelled; this document is not valid as an active e-Invoice.'
                            : 'The IRN status could not be verified; ask an administrator to reconcile this document.'}
                  </p>
                )}
              </>
            ) : null}
            {docType === 'bill_of_supply' && invoice.gst ? (
              <p>Composition taxable person, not eligible to collect tax on supplies. GSTIN {invoice.seller.gstin} · Place of supply: {invoice.gst.placeOfSupplyStateCode ?? '—'}</p>
            ) : null}
            <p>Table session: {invoice.sessionReference}</p>
            <p className="mt-1">Opened {invoice.sessionOpenedAt} · Closed {invoice.sessionClosedAt}</p>
            {invoice.payments.length ? (
              <div className="mt-3 space-y-1">
                {invoice.payments.map((payment, index) => (
                  <p key={`${payment.receivedAt}-${index}`}>
                    {paymentMethodLabel(payment.method)} · {formatBillMoney(payment.amountPaise)} · {payment.receivedAt}
                  </p>
                ))}
              </div>
            ) : null}
            {invoice.supersedesInvoiceId ? (
              <p className="mt-2">
                Replacement document; previous document is voided.{' '}
                {!shared ? (
                  <Link href={`/invoice/${invoice.supersedesInvoiceId}`} className="underline underline-offset-2">
                    Open the voided predecessor
                  </Link>
                ) : null}
              </p>
            ) : null}
            <p className="mt-3 text-center">{invoice.seller.billFooterNote || 'Thank you.'}</p>
          </footer>
        </article>

        {!shared && (canCreateShareLink || shareLinks.length > 0) ? (
          <section aria-label="Secure receipt links" className="mx-auto mt-4 max-w-[760px] rounded-[14px] border border-hair bg-card p-5 print:hidden">
            <h2 className="text-[13px] font-semibold">Secure receipt links</h2>
            <p className="mt-1 text-[11.5px] leading-[1.45] text-gink-64">
              Links show this issued receipt only, expire after 24 hours, and can be revoked. The raw link is shown only when first created.
            </p>
            {shareMessage ? <p role="status" className="mt-2 text-[11.5px] text-gink-64">{shareMessage}</p> : null}
            {createdLink && !copyBlockReason ? (
              <div className="mt-3 flex flex-wrap gap-2">
                <input
                  aria-label="New secure receipt link"
                  readOnly
                  value={createdLink.href}
                  className="min-w-0 flex-1 rounded border border-hair bg-paper px-2 py-1.5 text-[11.5px]"
                />
                <button type="button" className={btn('ghost', 'sm')} onClick={() => void copyCreatedLink(createdLink.href)}>
                  Copy link
                </button>
                <span className="self-center text-[10.5px] text-gink-46">Expires {new Date(createdLink.expiresAt).toLocaleString()}</span>
              </div>
            ) : null}
            {shareLinks.length ? (
              <ul className="mt-3 divide-y divide-hair">
                {shareLinks.map((link) => {
                  const expired = Date.now() >= new Date(link.expiresAt).getTime();
                  const status = link.revokedAt
                    ? 'Revoked'
                    : expired
                      ? 'Expired'
                      : copyBlockReason
                        ? 'Unavailable — document needs review'
                        : 'Active';
                  return (
                    <li key={link.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-[11.5px]">
                      <span>
                        {status} · expires {new Date(link.expiresAt).toLocaleString()} · opened {link.accessCount} time{link.accessCount === 1 ? '' : 's'}
                        {link.lastAccessedAt ? ` · last opened ${new Date(link.lastAccessedAt).toLocaleString()}` : ''}
                      </span>
                      {!link.revokedAt && !expired ? (
                        <button type="button" className={btn('quiet', 'sm')} onClick={() => void revokeLink(link.id)} disabled={shareBusy}>
                          Revoke link
                        </button>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            ) : <p className="mt-3 text-[11.5px] text-gink-46">No receipt links have been created.</p>}
          </section>
        ) : null}

        {invoice.paymentReceipts.length ? (
          <section data-supplemental-payment-receipts className="mx-auto mt-4 max-w-[760px] rounded-[14px] border border-hair bg-card p-5 print:hidden">
            <h2 className="text-[13px] font-semibold">Later payment receipts</h2>
            <p className="mt-1 text-[11.5px] leading-[1.45] text-gink-64">
              These are separate acknowledgements for payments received after this invoice was issued. They do not change the printed invoice above.
            </p>
            <ul className="mt-3 divide-y divide-hair">
              {invoice.paymentReceipts.map((receipt) => (
                <li key={receipt.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-[11.5px]">
                  <span>
                    <span className="font-mono font-medium">{receipt.reference}</span>
                    <span className="ml-2 text-gink-64">{receipt.receivedAt}</span>
                    <span className="ml-2 font-medium">{formatBillMoney(receipt.amountPaise)}</span>
                  </span>
                  <Link href={`/invoice/payment/${receipt.id}`} className="font-medium underline decoration-hair-strong underline-offset-2">
                    Open payment receipt
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </main>

      {shareSheetOpen && !copyBlockReason ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Share receipt options"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-3 sm:items-center print:hidden"
        >
          <div className="w-full max-w-[420px] rounded-[18px] border border-hair bg-card p-5 shadow-[0_20px_50px_rgba(0,0,0,.22)]">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-semibold tracking-[0.12em] text-gink-46 uppercase">
                  Share {docTitle}
                </p>
                <h2 className="mt-0.5 text-[15px] font-semibold text-gink">
                  {invoice.number} · {formatBillMoney(invoice.totals.totalPaise)}
                </h2>
              </div>
              <button
                type="button"
                className={btn('quiet', 'sm')}
                onClick={() => setShareSheetOpen(false)}
                aria-label="Close share sheet"
              >
                Close
              </button>
            </div>

            {activeShareUrl ? (
              <div className="mt-3 flex items-center gap-2 rounded-[10px] border border-hair bg-paper px-2.5 py-2">
                <input
                  readOnly
                  aria-label="Shareable bill link"
                  value={activeShareUrl}
                  className="min-w-0 flex-1 bg-transparent text-[11.5px] text-gink outline-none"
                />
                <button type="button" className={btn('ghost', 'sm')} onClick={() => void copyShareUrl()}>
                  {shareCopied ? 'Copied!' : 'Copy'}
                </button>
              </div>
            ) : (
              <p className="mt-3 text-[11.5px] text-gink-64">
                {shareBusy ? 'Creating 24-hour secure bill link…' : 'Sharing formatted bill summary (link ready when signed in).'}
              </p>
            )}

            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              <a
                href={whatsAppLink('', fullShareMessage)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex flex-col items-center justify-center gap-1 rounded-[12px] border border-hair bg-paper px-3 py-3 text-center text-[12.5px] font-medium text-gink transition hover:border-hair-strong hover:bg-paper-deep"
              >
                <span className="text-[13.5px] font-semibold text-[#15803d]">WhatsApp</span>
                <span className="text-[10.5px] text-gink-46">Send bill &amp; link</span>
              </a>
              <a
                href={`mailto:?subject=${encodeURIComponent(`${invoice.seller.name} · ${docTitle} ${invoice.number}`)}&body=${encodeURIComponent(fullShareMessage)}`}
                className="flex flex-col items-center justify-center gap-1 rounded-[12px] border border-hair bg-paper px-3 py-3 text-center text-[12.5px] font-medium text-gink transition hover:border-hair-strong hover:bg-paper-deep"
              >
                <span className="text-[13.5px] font-semibold text-gink">Email</span>
                <span className="text-[10.5px] text-gink-46">Mail app</span>
              </a>
              <a
                href={`sms:?body=${encodeURIComponent(fullShareMessage)}`}
                className="flex flex-col items-center justify-center gap-1 rounded-[12px] border border-hair bg-paper px-3 py-3 text-center text-[12.5px] font-medium text-gink transition hover:border-hair-strong hover:bg-paper-deep"
              >
                <span className="text-[13.5px] font-semibold text-gink">SMS</span>
                <span className="text-[10.5px] text-gink-46">Text message</span>
              </a>
              <button
                type="button"
                onClick={() => void copyShareUrl()}
                className="flex flex-col items-center justify-center gap-1 rounded-[12px] border border-hair bg-paper px-3 py-3 text-center text-[12.5px] font-medium text-gink transition hover:border-hair-strong hover:bg-paper-deep"
              >
                <span className="text-[13.5px] font-semibold text-gink">
                  {shareCopied ? 'Copied!' : activeShareUrl ? 'Copy link' : 'Copy summary'}
                </span>
                <span className="text-[10.5px] text-gink-46">Clipboard</span>
              </button>
              <button
                type="button"
                onClick={triggerNativeShare}
                className="flex flex-col items-center justify-center gap-1 rounded-[12px] border border-hair bg-paper px-3 py-3 text-center text-[12.5px] font-medium text-gink transition hover:border-hair-strong hover:bg-paper-deep sm:col-span-2"
              >
                <span className="text-[13.5px] font-semibold text-gink">More apps</span>
                <span className="text-[10.5px] text-gink-46">Instagram, Telegram, AirDrop…</span>
              </button>
            </div>

            {shareMessage ? (
              <p role="status" className="mt-3 text-[11.5px] text-gink-64">
                {shareMessage}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Summary({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3 border-b border-hair py-1.5">
      <span className="text-gink-64">{label}</span>
      <span className="text-right tabular-nums">{value}</span>
    </div>
  );
}

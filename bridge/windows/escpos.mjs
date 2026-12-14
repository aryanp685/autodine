/**
 * Pure ESC/POS binary encoder for AutoDine PrintBridgeJob payloads.
 * Supports 58mm (32 cols) and 80mm (48 cols), duplicate banners,
 * GST summary fields, IRN text, and native ESC/POS QR code (`GS ( k`).
 */

const ESC = 0x1b;
const GS = 0x1d;
const LF = 0x0a;

function formatInr(paise) {
  if (!Number.isSafeInteger(paise)) throw new Error('Invalid paise amount');
  const digits = String(Math.abs(paise)).padStart(3, '0');
  return `${paise < 0 ? '-' : ''}Rs.${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

// This bridge uses ASCII printer fonts. Never send user text as control bytes.
function receiptText(value) {
  const str = String(value ?? '').replace(/₹/g, 'Rs.').replace(/×/g, 'x')
    .replace(/[–—−]/g, '-').replace(/[’‘]/g, "'").replace(/[“”]/g, '"')
    .replace(/[·•]/g, '*').replace(/\s/g, ' ');
  if (/[^\x20-\x7e]/.test(str)) throw new Error('Unsupported printer text');
  return str;
}

function padRow(left, right, width) {
  const l = String(left ?? '');
  const r = String(right ?? '');
  if (l.length + r.length + 1 <= width) {
    return l + ' '.repeat(width - l.length - r.length) + r;
  }
  const maxLeft = Math.max(4, width - r.length - 1);
  return `${l.slice(0, maxLeft)} ${r}`;
}

function encodeQrCommands(data) {
  const payload = Buffer.from(String(data ?? ''), 'utf8');
  if (!payload.length) return Buffer.alloc(0);
  const storeLen = payload.length + 3;
  if (storeLen > 0xffff) throw new Error('QR data exceeds printer command length');
  const pL = storeLen & 0xff;
  const pH = (storeLen >> 8) & 0xff;
  return Buffer.concat([
    // Center align
    Buffer.from([ESC, 0x61, 0x01]),
    // Model 2
    Buffer.from([GS, 0x28, 0x6b, 0x04, 0x00, 0x31, 0x41, 0x32, 0x00]),
    // Module size 4
    Buffer.from([GS, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x43, 0x04]),
    // Error correction level M (49)
    Buffer.from([GS, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x45, 0x31]),
    // Store data
    Buffer.from([GS, 0x28, 0x6b, pL, pH, 0x31, 0x50, 0x30]),
    payload,
    // Print QR
    Buffer.from([GS, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x51, 0x30]),
    Buffer.from([LF]),
    // Left align
    Buffer.from([ESC, 0x61, 0x00]),
  ]);
}

export function encodeEscPosReceipt(job) {
  const cols = job?.widthMm === 58 ? 32 : 48;
  const sep = '-'.repeat(cols);
  const chunks = [];

  const text = (value) => {
    let line = receiptText(value);
    while (line.length > cols) {
      const space = line.lastIndexOf(' ', cols);
      const end = space > 0 ? space : cols;
      chunks.push(Buffer.from(line.slice(0, end) + '\n', 'ascii'));
      line = line.slice(end).trimStart();
    }
    chunks.push(Buffer.from(line + '\n', 'ascii'));
  };
  const pair = (label, value) => {
    const left = receiptText(label);
    const right = receiptText(value);
    if (left.length + right.length < cols) return text(padRow(left, right, cols));
    text(left);
    if (right) text(right.padStart(cols));
  };
  const raw = (bytes) => chunks.push(Buffer.from(bytes));

  // Initialize printer
  raw([ESC, 0x40]);

  if (job.isDuplicate) {
    raw([ESC, 0x61, 0x01, ESC, 0x45, 0x01]);
    text(`*** DUPLICATE COPY #${Math.max(2, Number(job.copyNumber ?? 2))} ***`);
    raw([ESC, 0x45, 0x00, ESC, 0x61, 0x00]);
    text(sep);
  }

  // Header
  raw([ESC, 0x61, 0x01, ESC, 0x45, 0x01]);
  text(String(job.sellerName ?? 'AutoDine'));
  raw([ESC, 0x45, 0x00]);
  if (job.sellerAddress) {
    for (const line of String(job.sellerAddress).split(/\r?\n/)) {
      if (line.trim()) text(line.trim());
    }
  }
  if (job.gstin) text(`GSTIN: ${job.gstin}`);
  if (job.fssaiNumber) text(`FSSAI: ${job.fssaiNumber}`);
  const docLabel =
    job.documentType === 'gst_tax_invoice'
      ? 'TAX INVOICE'
      : job.documentType === 'bill_of_supply'
        ? 'BILL OF SUPPLY'
        : 'CUSTOMER RECEIPT';
  raw([ESC, 0x45, 0x01]);
  text(docLabel);
  raw([ESC, 0x45, 0x00, ESC, 0x61, 0x00]);
  text(sep);

  pair(`No: ${job.invoiceNumber}`, job.tableLabel ? `Tbl ${job.tableLabel}` : '');
  if (job.issuedAt) text(String(job.issuedAt));
  text(sep);

  pair('ITEM / QTY x RATE', 'AMOUNT');
  text(sep);
  for (const line of job.lines ?? []) {
    raw([ESC, 0x45, 0x01]);
    text(line.name);
    raw([ESC, 0x45, 0x00]);
    const meta = [line.variant, ...(line.addons ?? [])].filter(Boolean).join(', ');
    if (meta) text(`  ${meta}`);
    const rate = line.unitPricePaise == null ? `Qty ${line.qty}` : `${line.qty} x ${formatInr(line.unitPricePaise)}`;
    pair(rate, formatInr(line.amountPaise));
  }
  text(sep);

  const totals = job.totals ?? {};
  pair('Items total', formatInr(totals.subtotalPaise));
  if ((totals.discountPaise ?? 0) > 0) {
    pair('Discount', `-${formatInr(totals.discountPaise)}`);
  }
  if ((totals.serviceChargePaise ?? 0) > 0) {
    pair('Service charge', formatInr(totals.serviceChargePaise));
  }
  if ((totals.packagingChargePaise ?? 0) > 0) {
    pair('Packaging', formatInr(totals.packagingChargePaise));
  }
  if ((totals.deliveryChargePaise ?? 0) > 0) {
    pair('Delivery', formatInr(totals.deliveryChargePaise));
  }
  if (totals.otherChargesPaise > 0 && !totals.serviceChargePaise && !totals.packagingChargePaise && !totals.deliveryChargePaise) {
    pair('Other charges', formatInr(totals.otherChargesPaise));
  }
  if ((totals.taxPaise ?? 0) > 0) {
    pair(job.documentType === 'gst_tax_invoice' ? 'GST included' : 'Total tax', formatInr(totals.taxPaise));
  }
  if ((totals.roundOffPaise ?? 0) !== 0) {
    const ro = Number(totals.roundOffPaise);
    pair('Round-off', `${ro > 0 ? '+' : '-'}${formatInr(Math.abs(ro))}`);
  }
  text(sep);
  raw([ESC, 0x45, 0x01]);
  pair('TOTAL PAYABLE', formatInr(totals.totalPaise));
  raw([ESC, 0x45, 0x00]);
  if (totals.paidPaise != null) pair('Amount paid', formatInr(totals.paidPaise));
  if (totals.outstandingPaise != null) {
    raw([ESC, 0x45, 0x01]);
    pair('BALANCE DUE', formatInr(totals.outstandingPaise));
    raw([ESC, 0x45, 0x00]);
  }
  text('='.repeat(cols));

  if (job.irn) {
    text(`IRN: ${job.irn}`);
  }
  if (job.ackNo) text(`Ack No: ${job.ackNo}`);
  if (job.signedQrPayload) {
    chunks.push(encodeQrCommands(job.signedQrPayload));
  }

  raw([ESC, 0x61, 0x01]);
  text(String(job.footerNote || 'Thank you for dining with us!'));
  raw([ESC, 0x61, 0x00, LF, LF, LF]);

  // Partial cut (GS V 66 0)
  raw([GS, 0x56, 0x42, 0x00]);
  return Buffer.concat(chunks);
}

/**
 * Pure ESC/POS binary encoder for AutoDine KOT slips (58mm / 80mm).
 * Intentionally carries ZERO prices, taxes, or payment details.
 */
export function encodeEscPosKot(job) {
  const cols = job?.widthMm === 58 ? 32 : 48;
  const sep = '-'.repeat(cols);
  const dbl = '='.repeat(cols);
  const chunks = [];

  const toAscii = (str) => String(str ?? '').replace(/[^\x20-\x7e]/g, ' ').trim();
  const text = (str) => chunks.push(Buffer.from(`${str}\n`, 'ascii'));
  const raw = (bytes) => chunks.push(Buffer.from(bytes));

  // Initialize printer
  raw([ESC, 0x40]);

  if (job.isReprint) {
    raw([ESC, 0x61, 0x01, ESC, 0x45, 0x01]);
    text(`*** REPRINT #${Math.max(2, Number(job.copyNumber ?? 2))} ***`);
    raw([ESC, 0x45, 0x00, ESC, 0x61, 0x00]);
  }

  const typeBanner =
    job.ticketType === 'void'
      ? '** CANCEL KOT **'
      : job.ticketType === 'modified'
        ? '** MODIFIED KOT **'
        : job.ticketType === 'addon'
          ? '** ADD-ON KOT **'
          : '** NEW KOT **';

  raw([ESC, 0x61, 0x01, ESC, 0x45, 0x01]);
  // Double height + bold for instant pass legibility
  raw([GS, 0x21, 0x01]);
  text(typeBanner);
  raw([GS, 0x21, 0x00]);
  if (job.stationLabel) {
    text(`[ ${toAscii(job.stationLabel).toUpperCase()} ]`.slice(0, cols));
  }
  raw([ESC, 0x45, 0x00, ESC, 0x61, 0x00]);
  text(dbl);

  raw([ESC, 0x45, 0x01]);
  text(padRow(toAscii(job.kotCode || 'KOT'), `Ord: ${toAscii(job.orderCode || '')}`, cols));
  const tbl = toAscii(job.tableLabel || 'Counter');
  const ch = toAscii(job.channelLabel || '');
  text(padRow(ch && ch !== tbl ? `${tbl} (${ch})` : tbl, toAscii(job.createdAtLabel || ''), cols));
  raw([ESC, 0x45, 0x00]);
  text(sep);

  for (const item of job.items ?? []) {
    const delta = Number(item.qtyDelta ?? 0);
    const absQty = Math.abs(delta);
    const qtyPrefix =
      job.ticketType === 'void'
        ? `CANCEL ${absQty}x`
        : job.ticketType === 'modified'
          ? delta > 0
            ? `+${absQty}x`
            : `-${absQty}x`
          : `${absQty}x`;
    const vegTag = item.isVeg === true ? ' [V]' : item.isVeg === false ? ' [NV]' : '';
    const removeTag = job.ticketType === 'modified' && delta < 0 ? ' (REMOVE)' : '';
    const lineText = `${qtyPrefix} ${toAscii(item.name)}${vegTag}${removeTag}`;

    raw([ESC, 0x45, 0x01]);
    // Wrap long dish lines cleanly at column width
    for (let i = 0; i < lineText.length; i += cols) {
      text(lineText.slice(i, i + cols));
    }
    raw([ESC, 0x45, 0x00]);

    const mods = [item.variant, ...(Array.isArray(item.addons) ? item.addons : [])]
      .map(toAscii)
      .filter(Boolean)
      .join(', ');
    if (mods) {
      const modLine = `   (${mods})`;
      for (let i = 0; i < modLine.length; i += cols) {
        text(modLine.slice(i, i + cols));
      }
    }
  }

  text(sep);
  if (job.note && toAscii(job.note)) {
    raw([ESC, 0x45, 0x01]);
    const noteText = `NOTE: ${toAscii(job.note)}`;
    for (let i = 0; i < noteText.length; i += cols) {
      text(noteText.slice(i, i + cols));
    }
    raw([ESC, 0x45, 0x00]);
    text(sep);
  }

  if (job.restaurantName) {
    raw([ESC, 0x61, 0x01]);
    text(toAscii(job.restaurantName).slice(0, cols));
    raw([ESC, 0x61, 0x00]);
  }
  raw([LF, LF, LF]);

  // Partial cut (GS V 66 0)
  raw([GS, 0x56, 0x42, 0x00]);
  return Buffer.concat(chunks);
}

export function encodeTestSlip(paperWidth = '80mm', restaurantName = 'AutoDine') {
  return encodeEscPosReceipt({
    invoiceId: 'test-print',
    invoiceNumber: 'TEST-001',
    widthMm: paperWidth === '58mm' ? 58 : 80,
    isDuplicate: false,
    copyNumber: 1,
    documentType: 'receipt',
    sellerName: restaurantName,
    sellerAddress: 'AutoDine Print Bridge Test',
    issuedAt: new Date().toISOString().slice(0, 19).replace('T', ' '),
    tableLabel: 'TEST',
    lines: [{ qty: 1, name: 'Printer Connectivity OK', variant: paperWidth, addons: [], amountPaise: 0 }],
    totals: {
      subtotalPaise: 0,
      discountPaise: 0,
      serviceChargePaise: 0,
      packagingChargePaise: 0,
      deliveryChargePaise: 0,
      roundOffPaise: 0,
      taxPaise: 0,
      totalPaise: 0,
    },
    footerNote: 'Printer ready.',
  });
}

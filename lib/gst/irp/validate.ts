/**
 * Structural validation and invoice-binding checks for an IRP signed-QR payload.
 *
 * HONEST LIMITATION: this module does not cryptographically verify the NIC / IRP
 * signature. That requires a pinned, currently approved IRP public key and key-
 * rotation policy. It does verify that the decoded QR is well-formed and that
 * its seller, buyer, document number/type, total, and IRN match the immutable
 * invoice snapshot. Treat a matching payload as data-bound, not as an
 * independently verified cryptographic signature.
 */

export type SignedQrParse =
  | { ok: true; fields: { sellerGstin: string; buyerGstin: string | null; docNo: string; docTyp: string; totInvVal: number; irn: string } }
  | { ok: false; reason: string };

export type SignedQrInvoiceExpectation = {
  irn: unknown;
  sellerGstin: unknown;
  buyerGstin: unknown;
  documentNumber: unknown;
  documentType: unknown;
  totalPaise: unknown;
};

const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/;
const IRN = /^[0-9a-f]{64}$/;
const MAX_SIGNED_QR_LENGTH = 16_384;

function decodeBase64Utf8(value: string): string | null {
  if (!value || value.length > MAX_SIGNED_QR_LENGTH || !/^[A-Za-z0-9+/_-]+={0,2}$/.test(value)) return null;
  const unpadded = value.replace(/=+$/, '');
  const suppliedPadding = value.length - unpadded.length;
  const remainder = unpadded.length % 4;
  if (remainder === 1) return null;
  const requiredPadding = (4 - remainder) % 4;
  if (suppliedPadding > 0 && suppliedPadding !== requiredPadding) return null;

  const normalized = unpadded.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(requiredPadding);
  const bytes = Buffer.from(normalized, 'base64');
  // Buffer's base64 decoder is intentionally forgiving. Round-tripping rejects
  // ignored characters, impossible padding, and non-canonical trailing bits.
  if (bytes.toString('base64').replace(/=+$/, '') !== normalized.replace(/=+$/, '')) return null;
  const decoded = bytes.toString('utf8');
  if (!Buffer.from(decoded, 'utf8').equals(bytes)) return null;
  return decoded;
}

function parseRupees(value: unknown): number | null {
  const text = typeof value === 'number' && Number.isFinite(value)
    ? String(value)
    : typeof value === 'string'
      ? value
      : '';
  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) return null;
  const parsed = Number(text);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function safePaise(value: unknown): number | null {
  if (typeof value === 'number') return Number.isSafeInteger(value) && value >= 0 ? value : null;
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

/** Checks the base64 JSON structure only; no IRP signature is verified here. */
export function parseSignedQr(signedQrCode: string): SignedQrParse {
  const decoded = decodeBase64Utf8(signedQrCode);
  if (decoded === null) return { ok: false, reason: 'Signed QR is not valid base64-encoded UTF-8.' };

  let raw: unknown;
  try {
    raw = JSON.parse(decoded);
  } catch {
    return { ok: false, reason: 'Signed QR does not decode to JSON.' };
  }
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, reason: 'Signed QR payload is not an object.' };
  }

  const o = raw as Record<string, unknown>;
  const sellerGstin = typeof o.SellerGstin === 'string' ? o.SellerGstin : '';
  const buyerValue = o.BuyerGstin;
  if (buyerValue != null && typeof buyerValue !== 'string') {
    return { ok: false, reason: 'Signed QR buyer GSTIN is malformed.' };
  }
  const buyerGstin = typeof buyerValue === 'string' ? buyerValue : null;
  const docNo = typeof o.DocNo === 'string' ? o.DocNo : '';
  const docTyp = typeof o.DocTyp === 'string' ? o.DocTyp : '';
  const totInvVal = parseRupees(o.TotInvVal);
  const irn = typeof o.Irn === 'string' ? o.Irn : '';

  if (!GSTIN.test(sellerGstin)) {
    return { ok: false, reason: 'Signed QR seller GSTIN is missing or malformed.' };
  }
  if (buyerGstin !== null && (!GSTIN.test(buyerGstin) || buyerGstin !== buyerGstin.trim())) {
    return { ok: false, reason: 'Signed QR buyer GSTIN is malformed.' };
  }
  if (!docNo || !docTyp || docNo !== docNo.trim() || docTyp !== docTyp.trim()) {
    return { ok: false, reason: 'Signed QR DocNo or DocTyp is missing or malformed.' };
  }
  if (totInvVal === null) {
    return { ok: false, reason: 'Signed QR total invoice value is not a non-negative amount in rupees.' };
  }
  if (!IRN.test(irn)) {
    return { ok: false, reason: 'Signed QR IRN is missing or malformed.' };
  }

  return { ok: true, fields: { sellerGstin, buyerGstin, docNo, docTyp, totInvVal, irn } };
}

/**
 * Verifies that a structurally valid QR carries the exact identity and amount
 * recorded on an issued GST tax invoice. This binds QR content to the invoice
 * snapshot; it is deliberately not named or described as signature verification.
 */
export function validateSignedQrInvoiceBinding(
  signedQrCode: string,
  expected: SignedQrInvoiceExpectation,
): SignedQrParse {
  const irn = typeof expected.irn === 'string' ? expected.irn : '';
  const sellerGstin = typeof expected.sellerGstin === 'string' ? expected.sellerGstin : '';
  const buyerGstin = expected.buyerGstin == null
    ? null
    : typeof expected.buyerGstin === 'string'
      ? expected.buyerGstin
      : undefined;
  const documentNumber = typeof expected.documentNumber === 'string' ? expected.documentNumber : '';
  const totalPaise = safePaise(expected.totalPaise);

  const expectedDocType = expected.documentType === 'gst_tax_invoice' ? 'INV' : expected.documentType;
  if (expectedDocType !== 'INV') {
    return { ok: false, reason: 'Only GST tax invoices can carry generated invoice QR proof.' };
  }
  if (!IRN.test(irn)) return { ok: false, reason: 'The invoice IRN is missing or malformed.' };
  if (!GSTIN.test(sellerGstin)) return { ok: false, reason: 'The invoice seller GSTIN is missing or malformed.' };
  if (buyerGstin === undefined || (buyerGstin !== null && (!GSTIN.test(buyerGstin) || buyerGstin !== buyerGstin.trim()))) {
    return { ok: false, reason: 'The invoice buyer GSTIN is malformed.' };
  }
  if (!documentNumber || documentNumber !== documentNumber.trim()) {
    return { ok: false, reason: 'The invoice number is missing or malformed.' };
  }
  if (totalPaise === null) return { ok: false, reason: 'The invoice total is missing or malformed.' };

  const parsed = parseSignedQr(signedQrCode);
  if (!parsed.ok) return parsed;
  if (parsed.fields.irn !== irn) return { ok: false, reason: 'Signed QR IRN does not match the invoice IRN.' };
  if (parsed.fields.sellerGstin !== sellerGstin) return { ok: false, reason: 'Signed QR seller GSTIN does not match the invoice.' };
  if (parsed.fields.buyerGstin !== buyerGstin) return { ok: false, reason: 'Signed QR buyer GSTIN does not match the invoice.' };
  if (parsed.fields.docNo !== documentNumber) return { ok: false, reason: 'Signed QR document number does not match the invoice.' };
  if (parsed.fields.docTyp !== expectedDocType) return { ok: false, reason: 'Signed QR document type does not match the GST tax invoice.' };

  const qrTotalPaise = parsed.fields.totInvVal * 100;
  const roundedQrTotalPaise = Math.round(qrTotalPaise);
  if (!Number.isSafeInteger(roundedQrTotalPaise) ||
      Math.abs(qrTotalPaise - roundedQrTotalPaise) > 1e-7 ||
      roundedQrTotalPaise !== totalPaise) {
    return { ok: false, reason: 'Signed QR total does not match the invoice total.' };
  }
  return parsed;
}

/** IRN is exactly 64 lowercase hex characters. */
export function isIrn(value: string | null | undefined): boolean {
  return typeof value === 'string' && IRN.test(value);
}

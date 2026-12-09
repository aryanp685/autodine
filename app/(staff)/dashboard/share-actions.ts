'use server';

import { createHash, randomBytes } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { CASHIER_ROLES, getStaffContext } from '@/lib/db/staff';
import { validateSignedQrInvoiceBinding } from '@/lib/gst/irp/validate';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const object = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};

export type InvoiceShareActionResult =
  | { ok: true; id: string; path?: string; expiresAt?: string }
  | { ok: false; error: string };

/** Create a 24-hour, one-invoice bearer link; only the token digest is stored. */
export async function createInvoiceShareLinkAction(invoiceId: string): Promise<InvoiceShareActionResult> {
  const id = String(invoiceId ?? '').trim();
  if (!UUID.test(id)) return { ok: false, error: 'This receipt is invalid. Refresh the page.' };

  const staff = await getStaffContext();
  if (!staff) return { ok: false, error: 'Sign in to create a receipt link.' };
  if (!CASHIER_ROLES.includes(staff.role)) {
    return { ok: false, error: 'Only owner, manager and cashier roles can create receipt links.' };
  }

  const { data: invoice, error: invoiceError } = await staff.supabase
    .from('restaurant_invoices')
    .select('status, document_type, irp_status, irn, signed_qr_payload, invoice_number, seller_snapshot, customer_snapshot, totals_snapshot')
    .eq('id', id)
    .eq('restaurant_id', staff.restaurantId)
    .maybeSingle();
  if (invoiceError) return { ok: false, error: `Could not verify this invoice before sharing: ${invoiceError.message}` };
  if (!invoice || invoice.status !== 'issued') {
    return { ok: false, error: 'Only an issued invoice can be shared.' };
  }
  if (!['receipt', 'gst_tax_invoice', 'bill_of_supply'].includes(String(invoice.document_type))) {
    return { ok: false, error: 'This invoice type cannot be shared until it has been verified.' };
  }
  if (invoice.document_type === 'gst_tax_invoice') {
    if (invoice.irp_status !== 'not_required' && invoice.irp_status !== 'generated') {
      return { ok: false, error: 'Resolve the e-Invoice IRN before sharing this GST tax invoice.' };
    }
    if (invoice.irp_status === 'generated') {
      const seller = object(invoice.seller_snapshot);
      const customer = object(invoice.customer_snapshot);
      const totals = object(invoice.totals_snapshot);
      const qrBinding = validateSignedQrInvoiceBinding(
        typeof invoice.signed_qr_payload === 'string' ? invoice.signed_qr_payload : '',
        {
          irn: invoice.irn,
          sellerGstin: seller.gstin,
          buyerGstin: customer.gstin,
          documentNumber: invoice.invoice_number,
          documentType: invoice.document_type,
          totalPaise: totals.total_paise,
        },
      );
      if (!qrBinding.ok) {
        return { ok: false, error: `The generated e-Invoice proof does not match this invoice (${qrBinding.reason}). Ask an administrator to reconcile it before sharing.` };
      }
    }
  }

  const token = randomBytes(32).toString('base64url');
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const { data, error } = await staff.supabase.rpc('create_restaurant_invoice_share_link', {
    p_invoice_id: id,
    p_token_hash: tokenHash,
  });
  const created = data?.[0];
  if (error || !created?.share_link_id || !created.expires_at) {
    return { ok: false, error: error?.message ?? 'The receipt link could not be verified. Try again.' };
  }

  revalidatePath(`/invoice/${id}`);
  return {
    ok: true,
    id: created.share_link_id,
    path: `/receipt-share/${token}`,
    expiresAt: created.expires_at,
  };
}

/** Revoke one link; the database confirms restaurant membership and role. */
export async function revokeInvoiceShareLinkAction(shareLinkId: string): Promise<InvoiceShareActionResult> {
  const id = String(shareLinkId ?? '').trim();
  if (!UUID.test(id)) return { ok: false, error: 'This receipt link is invalid.' };

  const staff = await getStaffContext();
  if (!staff) return { ok: false, error: 'Sign in to revoke a receipt link.' };
  if (!CASHIER_ROLES.includes(staff.role)) {
    return { ok: false, error: 'Only owner, manager and cashier roles can revoke receipt links.' };
  }

  const { data, error } = await staff.supabase.rpc('revoke_restaurant_invoice_share_link', {
    p_share_link_id: id,
  });
  if (error || data !== true) {
    return { ok: false, error: error?.message ?? 'The receipt link was not found in this restaurant.' };
  }
  revalidatePath('/dashboard/invoices');
  return { ok: true, id };
}

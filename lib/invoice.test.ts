import { describe, expect, it } from 'vitest';
import { invoiceCopyBlockReason } from './invoice';

describe('invoiceCopyBlockReason', () => {
  it('blocks voided or unfamiliar invoice states and document types', () => {
    expect(invoiceCopyBlockReason({ status: 'voided', documentType: 'receipt', irpStatus: 'not_required' }))
      .toContain('void');
    expect(invoiceCopyBlockReason({ status: 'draft', documentType: 'receipt', irpStatus: 'not_required' }))
      .toContain('status could not be verified');
    expect(invoiceCopyBlockReason({ status: 'issued', documentType: 'proforma', irpStatus: 'not_required' }))
      .toContain('type could not be verified');
  });

  it.each(['pending', 'failed', 'cancelled', 'unknown', 'future_status'])(
    'blocks a GST tax invoice with unresolved IRP state %s',
    (irpStatus) => {
      expect(invoiceCopyBlockReason({ status: 'issued', documentType: 'gst_tax_invoice', irpStatus }))
        .toContain('Resolve the e-Invoice IRN');
    },
  );

  it.each(['not_required', 'generated'] as const)('allows an eligible GST tax invoice with %s IRP status', (irpStatus) => {
    expect(invoiceCopyBlockReason({ status: 'issued', documentType: 'gst_tax_invoice', irpStatus })).toBeNull();
  });

  it('does not apply the e-Invoice gate to non-GST receipts', () => {
    expect(invoiceCopyBlockReason({ status: 'issued', documentType: 'receipt', irpStatus: 'unknown' })).toBeNull();
  });
});

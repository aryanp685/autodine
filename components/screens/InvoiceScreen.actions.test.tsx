// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  reprint: vi.fn(),
  createShare: vi.fn(),
  revokeShare: vi.fn(),
}));

vi.mock('@/app/(staff)/dashboard/invoice-print-actions', () => ({
  recordInvoiceReprintAction: (...args: unknown[]) => mocks.reprint(...args),
}));
vi.mock('@/app/(staff)/dashboard/share-actions', () => ({
  createInvoiceShareLinkAction: (...args: unknown[]) => mocks.createShare(...args),
  revokeInvoiceShareLinkAction: (...args: unknown[]) => mocks.revokeShare(...args),
}));

import { InvoiceScreen } from './InvoiceScreen';
import type { ReceiptData } from '@/lib/db/invoice';

const invoice: ReceiptData = {
  id: 'invoice-1',
  restaurantId: 'restaurant-1',
  number: 'INV/26-27/000001',
  financialYear: '26-27',
  documentType: 'receipt',
  irpStatus: 'not_required',
  irn: null,
  recipient: null,
  gst: null,
  status: 'issued',
  issuedAt: '22 Nov 2026, 2:30 pm',
  issuedBy: null,
  supersedesInvoiceId: null,
  voidReason: null,
  tableLabel: 'T1',
  sessionReference: 'session-1',
  sessionOpenedAt: '22 Nov 2026, 1:30 pm',
  sessionClosedAt: '22 Nov 2026, 2:30 pm',
  seller: {
    name: 'Test Restaurant',
    address: '1 Test Road',
    phone: null,
    logoUrl: null,
    gstin: null,
    legalName: null,
    tradeName: null,
    stateCode: null,
  },
  totals: {
    subtotalPaise: 1000,
    ticketDiscountPaise: 0,
    billDiscountPaise: 0,
    taxablePaise: null,
    taxPaise: 0,
    otherChargesPaise: 0,
    totalPaise: 1000,
    paidPaise: 1000,
    outstandingPaise: 0,
    paymentStatus: 'paid',
  },
  payments: [],
  paymentReceipts: [],
  lines: [],
};

let host: HTMLDivElement;
let root: Root;
let print: ReturnType<typeof vi.fn>;

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  print = vi.fn();
  Object.defineProperty(window, 'print', { configurable: true, value: print });
  mocks.reprint.mockReset();
  mocks.createShare.mockReset();
  mocks.revokeShare.mockReset();
  mocks.reprint.mockResolvedValue({ ok: true, copyNumber: 1, isDuplicate: false });
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

function mount(data: ReceiptData = invoice) {
  act(() => root.render(<InvoiceScreen invoice={data} staffRole="cashier" />));
}

function printButton() {
  return [...host.querySelectorAll('button')].find((button) => button.textContent?.includes('Print / Save PDF')) as HTMLButtonElement | undefined;
}

describe('InvoiceScreen print audit', () => {
  it.each(['58mm', '80mm'])('keeps full item details and snapshot amounts on %s', (width) => {
    const itemName = 'Tandoori Paneer Tikka with fresh coriander and mint';
    mount({ ...invoice, lines: [{
      id: 'line', itemName, quantity: 2, unitPricePaise: 500, amountPaise: 1000,
      ticketCode: 'K12', variant: 'Large', addons: ['Extra mint'], isVeg: true,
    }] });
    const select = host.querySelector<HTMLSelectElement>('[aria-label="Receipt print layout"]')!;
    const choose = (value: string) => act(() => {
      select.value = value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    choose(width);
    const row = host.querySelector('[data-thermal] li');
    for (const text of [itemName, 'Large · Extra mint', 'Ticket K12', '2 × ₹5', '₹10']) {
      expect(row?.textContent).toContain(text);
    }
    choose('a4');
    expect(host.querySelector('[data-thermal]')).toBeNull();
    expect(host.querySelector('table')?.textContent).toContain(itemName);
  });

  it('does not open the browser print dialog when audit recording fails', async () => {
    mocks.reprint.mockResolvedValue({ ok: false, error: 'audit table unavailable' });
    mount();

    await act(async () => {
      printButton()?.click();
    });

    expect(mocks.reprint).toHaveBeenCalledWith('invoice-1', 'a4');
    expect(print).not.toHaveBeenCalled();
    expect(host.textContent).toContain('Print was not started because the copy could not be audited: audit table unavailable');
  });

  it('flushes the duplicate-copy marker before printing', async () => {
    mocks.reprint.mockResolvedValue({ ok: true, copyNumber: 2, isDuplicate: true });
    print.mockImplementation(() => {
      expect(host.textContent).toContain('DUPLICATE COPY #2');
    });
    mount();

    await act(async () => {
      printButton()?.click();
    });

    expect(print).toHaveBeenCalledTimes(1);
  });

  it('hides an already-open share sheet when the invoice becomes voided', async () => {
    mount();
    await act(async () => {
      [...host.querySelectorAll('button')].find((button) => button.textContent?.includes('Share receipt'))?.click();
    });
    expect(host.querySelector('[role="dialog"]')).not.toBeNull();

    mount({ ...invoice, status: 'voided', voidReason: 'Duplicate document' });
    expect(host.querySelector('[role="dialog"]')).toBeNull();
  });
});

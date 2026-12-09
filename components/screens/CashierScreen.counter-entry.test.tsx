// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { CashierScreenData } from '@/lib/db/cashier-screen';

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  createCounterOrderAction: vi.fn(),
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh, push: () => {}, replace: () => {} }),
}));
vi.mock('@/app/(staff)/cashier/actions', () => ({
  recordPaymentAction: async () => ({ ok: true }),
  createCounterOrderAction: (...args: unknown[]) => mocks.createCounterOrderAction(...args),
  applyBillingAdjustmentAction: async () => ({ ok: true }),
  recordSplitPaymentAction: async () => ({ ok: true }),
  recordRefundAction: async () => ({ ok: true }),
  applyCouponAction: async () => ({ ok: true }),
  splitBillAction: async () => ({ ok: true }),
}));
vi.mock('@/app/orders/actions', () => ({ cancelStaffOrderAction: async () => ({ ok: true }) }));

import { Cashier } from './CashierScreen';

const data: CashierScreenData = {
  restaurantId: 'restaurant-1',
  restaurantName: 'Saffron & Smoke',
  role: 'cashier',
  tables: [{ id: 'table-1', label: 'T1' }],
  menuItems: [
    {
      id: 'item-1',
      name: 'House Pizza',
      pricePaise: 18_000,
      variants: [
        { id: 'variant-small', name: 'Small', pricePaise: 15_000 },
        { id: 'variant-large', name: 'Large', pricePaise: 20_000 },
      ],
    },
  ],
  queue: [],
};

let root: Root | null = null;
let host: HTMLDivElement | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
  mocks.refresh.mockReset();
  mocks.createCounterOrderAction.mockReset();
});

function render(): HTMLDivElement {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(<Cashier data={data} />));
  return host;
}

function button(scope: HTMLElement, name: string): HTMLButtonElement {
  const result = Array.from(scope.querySelectorAll<HTMLButtonElement>('button')).find(
    (candidate) => candidate.getAttribute('aria-label') === name || candidate.textContent?.trim() === name,
  );
  if (!result) throw new Error(`No button named ${name}`);
  return result;
}

function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('counter order entry', () => {
  it('searches the full menu, preserves a chosen variant and lets staff adjust quantity', async () => {
    mocks.createCounterOrderAction.mockResolvedValue({
      ok: true,
      message: 'Created order',
      orderId: 'order-new',
    });
    const scope = render();

    await act(async () => button(scope, '+ New counter order').click());
    const search = scope.querySelector<HTMLInputElement>('input[aria-label="Search menu items"]');
    expect(search).not.toBeNull();
    await act(async () => setInputValue(search!, 'Large'));

    const addLarge = button(scope, 'Add House Pizza, Large');
    await act(async () => addLarge.click());
    expect(scope.textContent).toContain('1 × House Pizza · Large');
    expect(scope.textContent).toContain('Menu-price estimate ₹200');

    await act(async () => button(scope, 'Add one House Pizza · Large').click());
    expect(scope.textContent).toContain('2 × House Pizza · Large');
    expect(scope.textContent).toContain('Menu-price estimate ₹400');

    await act(async () => button(scope, 'Create counter order').click());
    expect(mocks.createCounterOrderAction).toHaveBeenCalledWith(
      expect.objectContaining({
        channel: 'dine_in',
        tableId: 'table-1',
        lines: [{ itemId: 'item-1', variantId: 'variant-large', qty: 2 }],
      }),
    );
  });
});

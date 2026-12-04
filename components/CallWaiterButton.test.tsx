// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

const mocks = vi.hoisted(() => ({
  callWaiterAction: vi.fn(),
}));

vi.mock('@/app/menu/waiter-actions', () => ({
  callWaiterAction: mocks.callWaiterAction,
}));

const { CallWaiterButton } = await import('./CallWaiterButton');

describe('CallWaiterButton', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.useFakeTimers();
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    mocks.callWaiterAction.mockReset();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
  });

  it('unlocks after 30s cooldown and sends a fresh idempotency key on re-call', async () => {
    mocks.callWaiterAction
      .mockResolvedValueOnce({ ok: true, state: 'created' })
      .mockResolvedValueOnce({ ok: true, state: 'recalled' });

    act(() => root.render(<CallWaiterButton />));
    const btn = () => container.querySelector<HTMLButtonElement>('button')!;
    expect(btn().textContent).toContain('Call a waiter');

    await act(async () => {
      btn().click();
    });
    expect(mocks.callWaiterAction).toHaveBeenCalledTimes(1);
    const firstKey = mocks.callWaiterAction.mock.calls[0][0] as string;
    expect(btn().disabled).toBe(true);
    expect(btn().textContent).toContain('Waiter called (30s)');

    // Advance full 30s cooldown
    await act(async () => {
      vi.advanceTimersByTime(30_000);
    });
    expect(btn().disabled).toBe(false);
    expect(btn().textContent).toContain('Call waiter again');

    await act(async () => {
      btn().click();
    });
    expect(mocks.callWaiterAction).toHaveBeenCalledTimes(2);
    const secondKey = mocks.callWaiterAction.mock.calls[1][0] as string;
    expect(secondKey).not.toBe(firstKey);
    expect(container.textContent).toContain('reminded a staff member');
  });
});

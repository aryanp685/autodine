// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

const mocks = vi.hoisted(() => ({
  markSessionPaidAction: vi.fn(),
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
vi.mock('@/app/(staff)/dashboard/actions', () => ({
  markSessionPaidAction: (...args: unknown[]) => mocks.markSessionPaidAction(...args),
}));

import { MarkSessionPaidButton } from './MarkSessionPaidButton';

const SESSION_ID = 'd220f1e4-f155-49b3-a56b-96b59ced7f50';
let root: Root | null = null;
let host: HTMLDivElement | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
  mocks.markSessionPaidAction.mockReset();
});

function render(): HTMLDivElement {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(<MarkSessionPaidButton sessionId={SESSION_ID} table="T4" />));
  return host;
}

describe('MarkSessionPaidButton — optional UPI reference', () => {
  it('enables UPI settlement with the reference left blank', async () => {
    mocks.markSessionPaidAction.mockResolvedValue({
      ok: true,
      paidAt: '2026-11-23T19:20:00.000Z',
    });
    const scope = render();
    const submit = scope.querySelector<HTMLButtonElement>('[data-mark-session-paid]');
    expect(submit?.disabled).toBe(true);

    await act(async () => {
      scope.querySelector<HTMLButtonElement>('[data-mark-method="upi"]')?.click();
    });

    const reference = scope.querySelector<HTMLInputElement>('[data-mark-upi-ref]');
    expect(reference?.value).toBe('');
    expect(scope.textContent).toContain('Optional — leave blank if the guest’s TRN is not available.');
    expect(submit?.disabled).toBe(false);

    await act(async () => {
      submit?.click();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mocks.markSessionPaidAction).toHaveBeenCalledWith(SESSION_ID, 'upi', '');
    expect(scope.textContent).toContain('Marked paid (UPI).');
  });
});

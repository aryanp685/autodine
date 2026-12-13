// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FloorBoard } from './FloorBoard';
import { FloorStats } from './FloorStats';

/**
 * The summary tile is the one count an owner acts on: pressing it must narrow
 * the board to exactly those tables. The tile and the board are separated by
 * the on-site code plate, so they talk through one DOM event -- which is
 * exactly the kind of wiring that can silently break.
 */

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
}));

function table(code: string, qr: 'active' | 'no-code') {
  return {
    id: code,
    code,
    label: '4 seater',
    seats: 4,
    qr,
    lastOrder: '—',
    ordersToday: 0,
    token: `qr_${code}`,
    scanUrl: `https://example.test/t/qr_${code}`,
    qrSvg: null,
  };
}

let root: Root;
let host: HTMLDivElement;

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe('the summary tile', () => {
  it('narrows the board to the tables that need attention', () => {
    const tables = [table('T1', 'active'), table('T8', 'no-code'), table('T11', 'no-code')];
    act(() => {
      root.render(
        <>
          <FloorStats total={3} live={1} needsAttention={2} off={0} />
          <FloorBoard tables={tables} live={false} restaurantName="Maddi" />
        </>,
      );
    });

    const tile = host.querySelector<HTMLButtonElement>('[aria-label="Needs attention, 2 of 3 tables"]');
    expect(tile).not.toBeNull();
    expect(host.textContent).toContain('3 tables on the floor');

    act(() => {
      tile?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(host.textContent).toContain('Showing 2 of 3 tables');
  });

  it('does not guess table archival from the restaurant-local count for today', () => {
    act(() => root.render(<FloorBoard tables={[table('T1', 'active')]} live restaurantName="Maddi" />));

    const deleteButton = [...host.querySelectorAll('button')].find((button) => button.textContent === 'Delete');
    expect(deleteButton).toBeTruthy();
    act(() => deleteButton?.click());

    expect(host.textContent).toContain('With order or waiter-call history, or an active guest session, it will be archived and disabled.');
    expect(host.textContent).toContain('Its current QR will stop working; otherwise the table and its QR will be deleted.');
    expect(host.textContent).toContain('Continue');
    expect(host.textContent).not.toContain('Archive it');
  });
});

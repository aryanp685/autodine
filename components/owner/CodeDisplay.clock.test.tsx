// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

/**
 * The wall-display countdown must follow the server's clock, not the tablet's.
 *
 * A tablet at the counter is the device most likely to be minutes off -- it may
 * never have had its time set. Trusting it showed an expired code as live for
 * the rest of its window (and refreshed late), which is the one failure mode
 * that makes the printed digits useless in a way nobody would notice.
 */

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const refresh = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh, push: () => {}, replace: () => {} }),
}));

import { CodeDisplay } from './CodeDisplay';

let root: Root | null = null;
let host: HTMLDivElement | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
  vi.useRealTimers();
  refresh.mockReset();
});

function render(): HTMLDivElement {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(<CodeDisplay code="482913" expiresAt={expiresAt} windowSeconds={600} restaurantName="Saffron & Smoke" serverNow={serverNow} />));
  return host;
}

const serverNow = '2026-12-07T10:00:00.000Z';
// The code dies five minutes after the server read it.
const expiresAt = '2026-12-07T10:05:00.000Z';

describe('CodeDisplay — a drifted tablet clock', () => {
  it('counts from the server reading, not from a clock ten minutes fast', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-07T10:10:00.000Z'));
    const scope = render();
    // 5:00 left of the server's window, not "0:00" from the device's clock.
    expect(scope.textContent).toContain('5:00');
    expect(scope.textContent).not.toContain('0:00');
  });

  it('counts from the server reading, not from a clock ten minutes slow', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-07T09:50:00.000Z'));
    const scope = render();
    // Without the offset this would claim 15 minutes of life for a code that
    // has five.
    expect(scope.textContent).toContain('5:00');
    expect(scope.textContent).not.toContain('15:00');
  });
});

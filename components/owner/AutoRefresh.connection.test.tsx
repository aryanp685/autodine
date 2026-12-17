// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AutoRefresh } from './AutoRefresh';

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
let root: Root;
let host: HTMLElement;
let connected: boolean;

function render(snapshot = 10, enabled = true) {
  act(() => root.render(<AutoRefresh enabled={enabled} seconds={20} snapshot={snapshot} />));
}

function network(up: boolean) {
  connected = up;
  act(() => { window.dispatchEvent(new Event(up ? 'online' : 'offline')); });
}

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.useFakeTimers();
  router.refresh.mockClear();
  connected = true;
  vi.spyOn(window.navigator, 'onLine', 'get').mockImplementation(() => connected);
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  host = document.createElement('div');
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('pauses offline, coalesces reconnect and visibility events and waits for fresh server data', () => {
  render();
  network(false);
  act(() => vi.advanceTimersByTime(60000));
  expect(host.textContent).toContain('Offline');
  expect(router.refresh).not.toHaveBeenCalled();
  network(true);
  act(() => { document.dispatchEvent(new Event('visibilitychange')); });
  expect(router.refresh).toHaveBeenCalledTimes(1);
  expect(host.textContent).toContain('Waiting for fresh data');
  render(11);
  expect(host.textContent).toBe('');
});

it('warns after three missed intervals and keeps the warning through a manual retry', () => {
  render();
  act(() => vi.advanceTimersByTime(59999));
  expect(host.textContent).toBe('');
  act(() => vi.advanceTimersByTime(1));
  expect(router.refresh).toHaveBeenCalledTimes(3);
  act(() => host.querySelector('button')!.click());
  expect(router.refresh).toHaveBeenCalledTimes(4);
  expect(host.textContent).toContain('Waiting for fresh data');
  render(8);
  expect(host.textContent).toBe('');
});

it('preserves editing during reconnect and removes listeners when disabled', () => {
  render();
  const input = document.body.appendChild(document.createElement('input'));
  input.focus();
  network(false);
  network(true);
  expect(router.refresh).not.toHaveBeenCalled();
  input.remove();
  render(11, false);
  network(false);
  network(true);
  act(() => vi.advanceTimersByTime(90000));
  expect(router.refresh).not.toHaveBeenCalled();
  expect(host.textContent).toBe('');
});

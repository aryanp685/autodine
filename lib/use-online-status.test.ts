// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

import { useOnlineStatus } from './use-online-status';

function fireOnline(online: boolean) {
  window.dispatchEvent(new Event(online ? 'online' : 'offline'));
}

/** Render the hook through a probe component; React 19 exposes it without a testing library. */
function probe(): { current: unknown; unmount: () => void } {
  let current: unknown;
  let skeleton: { unmount: () => void } | null = null;
  function Probe() {
    current = useOnlineStatus();
    return null;
  }
  const container = document.createElement('div');
  const root = createRoot(container);
  act(() => {
    root.render(createElement(Probe));
  });
  skeleton = { unmount: () => root.unmount() };
  return {
    get current() {
      return current;
    },
    unmount: () => skeleton?.unmount(),
  };
}

describe('useOnlineStatus', () => {
  it('reports the browser network state and follows the events', () => {
    const nav = { onLine: true };
    vi.stubGlobal('navigator', nav);
    const probeHandle = probe();
    expect(probeHandle.current).toBe(true);

    act(() => {
      nav.onLine = false;
      fireOnline(false);
    });
    expect(probeHandle.current).toBe(false);

    act(() => {
      nav.onLine = true;
      fireOnline(true);
    });
    expect(probeHandle.current).toBe(true);
    probeHandle.unmount();
    vi.unstubAllGlobals();
  });

  it('stops listening after unmount', () => {
    vi.stubGlobal('navigator', { onLine: true });
    const probeHandle = probe();
    probeHandle.unmount();
    act(() => fireOnline(false));
    expect(probeHandle.current).toBe(true);
    vi.unstubAllGlobals();
  });
});

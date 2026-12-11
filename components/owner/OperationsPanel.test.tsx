// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { OperationsPanel } from './OperationsPanel';

function incidentList() {
  return [
  {
    incidentId: 'incident-1',
    kind: 'health_probe_failed',
    severity: 'warning' as const,
    state: 'open' as const,
    count: 1,
    summary: 'The health probe failed.',
    firstSeenAt: Date.now() - 60_000,
    lastSeenAt: Date.now() - 60_000,
    acknowledgedBy: null,
    escalatedAt: null,
  },
  {
    incidentId: 'incident-2',
    kind: 'kitchen_channel_degraded',
    severity: 'critical' as const,
    state: 'open' as const,
    count: 2,
    summary: 'The kitchen channel is degraded.',
    firstSeenAt: Date.now() - 120_000,
    lastSeenAt: Date.now() - 60_000,
    acknowledgedBy: null,
    escalatedAt: null,
  },
  ];
}

function response(payload: unknown, ok = true, status = 200): Response {
  return { ok, status, json: async () => payload } as Response;
}

const fetchMock = vi.fn();
let host: HTMLDivElement;
let root: Root;
let resolveAcknowledgement: ((result: Response) => void) | null;

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  resolveAcknowledgement = null;
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (_input: RequestInfo | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { action?: string };
    if (body.action === 'list') return response({ incidents: incidentList() });
    if (body.action === 'acknowledge') {
      return await new Promise<Response>((resolve) => {
        resolveAcknowledgement = resolve;
      });
    }
    return response({});
  });
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

async function flushAsyncWork() {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

function buttonFor(incidentId: string, label: string): HTMLButtonElement {
  const incident = host.querySelector(`[data-incident-id="${incidentId}"]`);
  const button = [...(incident?.querySelectorAll('button') ?? [])].find(
    (candidate) => candidate.textContent?.trim() === label,
  );
  if (!(button instanceof HTMLButtonElement)) throw new Error(`Missing ${label} button in ${incidentId}`);
  return button;
}

/**
 * The disabled state is what the settings page passes when there is no
 * database behind the instance (demo, preview, unconfigured). It must not ask
 * the network, and it must not read like a healthy board.
 */
describe('OperationsPanel', () => {
  it('makes no claim and offers no retry when monitoring is unavailable', () => {
    const html = renderToStaticMarkup(<OperationsPanel disabled />);

    expect(html).toContain('Not available here');
    expect(html).toContain('Live incidents are not available in this environment.');
    expect(html).not.toContain('Nothing is open right now');
    expect(html).not.toContain('Refresh');
  });

  it('disarms and disables a second incident confirmation while another update is in flight', async () => {
    await act(async () => {
      root.render(<OperationsPanel />);
      await flushAsyncWork();
    });

    expect(host.querySelectorAll('[data-incident-id]')).toHaveLength(2);

    // Arm the second incident's two-step action, then start a different action.
    await act(async () => {
      buttonFor('incident-2', 'Resolve').click();
    });
    expect(host.querySelector('[data-incident-id="incident-2"] [role="status"]')?.textContent).toBe('Confirm?');
    expect(buttonFor('incident-2', 'Resolve').disabled).toBe(false);
    expect(buttonFor('incident-2', 'No').disabled).toBe(false);

    await act(async () => {
      buttonFor('incident-1', 'Acknowledge').click();
    });

    // The acknowledgment is deliberately held pending, so busy remains true.
    expect(fetchMock).toHaveBeenCalledTimes(2); // initial list + acknowledgment
    expect(resolveAcknowledgement).not.toBeNull();
    expect(host.querySelector('[data-incident-id="incident-2"] [role="status"]')).toBeNull();
    expect(buttonFor('incident-2', 'Resolve').disabled).toBe(true);
    expect(buttonFor('incident-2', 'Escalate').disabled).toBe(true);

    // A browser cannot activate a disabled confirmation; no second mutation is posted.
    await act(async () => {
      buttonFor('incident-2', 'Resolve').click();
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    await act(async () => {
      resolveAcknowledgement?.(response({ delivery: 'not_configured' }));
      await flushAsyncWork();
    });
    expect(fetchMock).toHaveBeenCalledTimes(3); // list refresh after the acknowledgment
  });
});

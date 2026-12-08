// @vitest-environment jsdom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { GlobalAnnouncementProvider, useAnnouncements } from './GlobalAnnouncementProvider';
import type { AnnouncementEvent, OrderAnnouncementEvent } from '@/lib/announcements/types';

const mocks = vi.hoisted(() => ({
  speechFinish: {
    current: null as ((outcome: {
      status: 'completed' | 'failed' | 'cancelled';
      reason?: string;
      completedSegments: number;
      totalSegments: number;
    }) => void) | null,
  },
  speechStart: { current: null as (() => void) | null },
  speech: {
    refreshVoices: vi.fn(),
    available: vi.fn(() => true),
    voiceName: vi.fn(() => 'Kitchen Hindi'),
    hindiVoices: vi.fn(() => [{ name: 'Kitchen Hindi', lang: 'hi-IN' }]),
    englishVoices: vi.fn(() => [{ name: 'Kitchen English', lang: 'en-IN' }]),
    setTargetFamily: vi.fn(),
    setVoiceName: vi.fn(() => true),
    setRateScale: vi.fn(),
    unavailable: vi.fn(() => false),
    stalled: vi.fn(() => false),
    clearStall: vi.fn(),
    cancel: vi.fn(),
    speak: vi.fn<(
      text: string,
      onEnd: (outcome: {
        status: 'completed' | 'failed' | 'cancelled';
        reason?: string;
        completedSegments: number;
        totalSegments: number;
      }) => void,
      onStart?: () => void,
    ) => void>(),
  },
  claimOrder: vi.fn(),
  recordOrderResult: vi.fn(),
  fetch: vi.fn(),
}));

vi.mock('next/navigation', () => ({ usePathname: () => '/kitchen' }));

vi.mock('@/app/(staff)/kitchen/actions', () => ({
  claimKitchenOrderAnnouncementAction: mocks.claimOrder,
  claimTableWaiterCallAnnouncementAction: vi.fn(),
  recordKitchenAnnouncementResultAction: mocks.recordOrderResult,
  recordTableWaiterCallAnnouncementAction: vi.fn(),
  resolveTableWaiterCallAction: vi.fn(),
}));

vi.mock('@/lib/speech', () => ({
  browserSpeechEnv: vi.fn(() => ({})),
  createChime: vi.fn(() => vi.fn()),
  createKitchenSpeech: vi.fn(() => mocks.speech),
}));

vi.mock('@/lib/server-speech', () => ({
  createServerSpeech: vi.fn(() => mocks.speech),
}));

vi.mock('@/lib/server-speech-browser', () => ({
  browserServerSpeechEnv: vi.fn(() => ({})),
}));

vi.mock('@/lib/dual-speech', () => ({
  createDualSpeech: vi.fn(() => mocks.speech),
}));

const RESTAURANT_ID = 'rest-1';

function makeOrder(orderId: string, eventAt: string): OrderAnnouncementEvent {
  return {
    kind: 'order',
    orderId,
    code: 'AD-204',
    table: 'T4',
    placedAt: eventAt,
    eventAt,
    items: [{ qty: 2, name: 'Paneer Tikka' }],
    note: null,
    announcementStatus: null,
  };
}

function response(events: AnnouncementEvent[], times = { requestAt: Date.now(), serverTime: Date.now() }) {
  return {
    ok: true,
    json: async () => ({
      restaurantId: RESTAURANT_ID,
      role: 'kitchen',
      capabilities: { canClaimOrders: true, canClaimWaiterCalls: true },
      openWaiterCallIds: [],
      events,
      serverTime: new Date(times.serverTime).toISOString(),
      requestAt: new Date(times.requestAt).toISOString(),
    }),
  };
}

function Probe() {
  const ctx = useAnnouncements();
  return (
    <>
      <output data-provider-notifications>{ctx.notifications.map((n) => n.id).join(',')}</output>
      <output data-provider-completed>{ctx.completedOrderIds.join(',')}</output>
      <output data-provider-active>{ctx.activeAnnouncementId ?? ''}</output>
    </>
  );
}

describe('GlobalAnnouncementProvider order lifecycle', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-04T12:00:00.000Z'));
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    localStorage.clear();
    sessionStorage.clear();

    mocks.speechFinish.current = null;
    mocks.speechStart.current = null;
    mocks.speech.speak.mockReset().mockImplementation((_text, onEnd, onStart) => {
      mocks.speechFinish.current = onEnd;
      mocks.speechStart.current = onStart ?? null;
    });
    mocks.speech.refreshVoices.mockClear();
    mocks.speech.available.mockReturnValue(true);
    mocks.speech.voiceName.mockReturnValue('Kitchen Hindi');
    mocks.speech.hindiVoices.mockReturnValue([{ name: 'Kitchen Hindi', lang: 'hi-IN' }]);
    mocks.speech.englishVoices.mockReturnValue([{ name: 'Kitchen English', lang: 'en-IN' }]);
    mocks.speech.setTargetFamily.mockClear();
    mocks.speech.setVoiceName.mockReturnValue(true);
    mocks.speech.setRateScale.mockClear();
    mocks.speech.unavailable.mockReturnValue(false);
    mocks.speech.stalled.mockReturnValue(false);
    mocks.speech.clearStall.mockClear();
    mocks.speech.cancel.mockClear();
    mocks.claimOrder.mockReset().mockResolvedValue({ ok: true, claimed: true });
    mocks.recordOrderResult.mockReset().mockResolvedValue({ ok: true });
    mocks.fetch.mockReset();
    vi.stubGlobal('fetch', mocks.fetch);

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('speaks a fresh order on the first staff poll and retires its banner on speech completion', async () => {
    const orderId = '11111111-1111-4111-8111-111111111111';
    // Simulate a kitchen tablet whose wall clock is twenty seconds behind
    // the server. Event timestamps and feed clocks use server time.
    const eventAt = new Date(Date.now() + 15_000).toISOString();
    const consoleLog = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    mocks.fetch.mockResolvedValueOnce(response([makeOrder(orderId, eventAt)], {
      requestAt: Date.now() + 20_000,
      serverTime: Date.now() + 20_001,
    }));

    act(() => root.render(
      <GlobalAnnouncementProvider restaurantId={RESTAURANT_ID}>
        <Probe />
      </GlobalAnnouncementProvider>,
    ));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });

    expect(mocks.fetch).toHaveBeenCalledTimes(1);
    expect(mocks.claimOrder).toHaveBeenCalledWith(orderId);
    expect(mocks.speech.speak).toHaveBeenCalledTimes(1);
    expect(mocks.speech.speak.mock.calls[0][0]).toContain('पनीर टिक्का');
    act(() => mocks.speechStart.current?.());
    expect(consoleLog).toHaveBeenCalledWith(`[announcement] event-to-audio-start: 5001ms for order:${orderId}`);
    expect(consoleLog).toHaveBeenCalledWith(`[announcement] event-to-notification: 5001ms for order:${orderId}`);
    expect(consoleLog).toHaveBeenCalledWith(`[announcement] event-to-speaker-claim: 5001ms for order:${orderId}`);
    expect(container.querySelector('[data-provider-notifications]')?.textContent).toContain(`order:${orderId}`);
    expect(container.querySelector('[data-provider-active]')?.textContent).toBe(`order:${orderId}`);

    await act(async () => {
      mocks.speechFinish.current?.({ status: 'completed', completedSegments: 1, totalSegments: 1 });
      await Promise.resolve();
    });

    expect(container.querySelector('[data-provider-completed]')?.textContent).toBe(orderId);
    expect(mocks.recordOrderResult).toHaveBeenCalledWith({ orderId, status: 'announced' });
  });

  it('retires the banner when the elected speaker completes the order on another device', async () => {
    const orderId = '33333333-3333-4333-8333-333333333333';
    const eventAt = new Date(Date.now() - 5_000).toISOString();
    const pending = makeOrder(orderId, eventAt);
    mocks.claimOrder.mockResolvedValueOnce({ ok: true, claimed: false });
    mocks.fetch
      .mockResolvedValueOnce(response([pending]))
      .mockResolvedValueOnce(response([{ ...pending, announcementStatus: 'announced' }]));

    act(() => root.render(
      <GlobalAnnouncementProvider restaurantId={RESTAURANT_ID}>
        <Probe />
      </GlobalAnnouncementProvider>,
    ));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    expect(container.querySelector('[data-provider-notifications]')?.textContent).toContain(`order:${orderId}`);
    expect(mocks.speech.speak).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(600);
    });

    expect(container.querySelector('[data-provider-completed]')?.textContent).toBe(orderId);
  });

  it('finds and starts a newly placed order on the next one-second poll', async () => {
    const orderId = '22222222-2222-4222-8222-222222222222';
    const eventAt = new Date(Date.now() - 250).toISOString();
    mocks.fetch
      .mockResolvedValueOnce(response([]))
      .mockResolvedValueOnce(response([makeOrder(orderId, eventAt)]));

    act(() => root.render(
      <GlobalAnnouncementProvider restaurantId={RESTAURANT_ID}>
        <Probe />
      </GlobalAnnouncementProvider>,
    ));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
    expect(mocks.speech.speak).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(600);
    });

    expect(mocks.fetch).toHaveBeenCalledTimes(2);
    expect(mocks.claimOrder).toHaveBeenCalledWith(orderId);
    expect(mocks.speech.speak).toHaveBeenCalledTimes(1);
    expect(container.querySelector('[data-provider-notifications]')?.textContent).toContain(`order:${orderId}`);
  });
});

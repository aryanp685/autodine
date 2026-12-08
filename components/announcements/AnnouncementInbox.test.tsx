// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { WrittenNotification } from '@/lib/announcements/types';

const mockState = vi.hoisted(() => ({
  notifications: [] as WrittenNotification[],
  settings: { soundOn: true, lang: 'hi' as 'hi' | 'hinglish' | 'en', voiceName: null as string | null },
  voiceAvailable: true,
  gestured: true,
  pendingVoiceCount: 0,
  completedOrderIds: [] as string[],
  activeAnnouncementId: null as string | null,
  resolvingCallIds: {} as Record<string, boolean>,
  resolveWaiterCall: vi.fn<(callId: string) => Promise<{ ok: boolean; error?: string }>>(),
  enableSound: vi.fn(),
  markRead: vi.fn(),
  markAllRead: vi.fn(),
  dismiss: vi.fn(),
  clearAll: vi.fn(),
}));

vi.mock('./GlobalAnnouncementProvider', () => ({
  useAnnouncementsOptional: () => ({
    notifications: mockState.notifications,
    unreadCount: mockState.notifications.filter((n) => !n.read).length,
    settings: mockState.settings,
    setSettings: vi.fn(),
    voiceAvailable: mockState.voiceAvailable,
    voiceName: 'Swara',
    hindiVoices: [],
    englishVoices: [],
    voiceState: 'ready',
    testVoice: vi.fn(),
    enableSound: mockState.enableSound,
    lastAnnouncement: null,
    speaking: false,
    gestured: mockState.gestured,
    pendingVoiceCount: mockState.pendingVoiceCount,
    completedOrderIds: mockState.completedOrderIds,
    activeAnnouncementId: mockState.activeAnnouncementId,
    openWaiterCallIds: [],
    resolvingCallIds: mockState.resolvingCallIds,
    resolveWaiterCall: mockState.resolveWaiterCall,
    markRead: mockState.markRead,
    markAllRead: mockState.markAllRead,
    dismiss: mockState.dismiss,
    clearAll: mockState.clearAll,
  }),
}));

const { AnnouncementInbox, AnnouncementToasts } = await import('./AnnouncementInbox');

function makeOrder(id: string, receivedAt: string, createdAt = receivedAt): WrittenNotification {
  return {
    id: `order:${id}`,
    kind: 'order',
    table: 'T4',
    title: 'नया ऑर्डर — टेबल T4',
    body: 'TH-1234 · 2x Paneer Tikka (Half), 3x Butter Naan, 1x Dal Makhani Note: Less spicy',
    orderDetails: {
      code: 'TH-1234',
      items: [
        { qty: 2, name: 'Paneer Tikka', detail: 'Half · Extra chutney' },
        { qty: 3, name: 'Butter Naan' },
        { qty: 1, name: 'Dal Makhani', detail: 'Full' },
      ],
      note: 'Less spicy, no onion',
    },
    createdAt,
    read: false,
    eventAt: createdAt,
    receivedAt,
  };
}

function makeWaiter(callId: string, receivedAt: string, ringCount = 1, resolved = false): WrittenNotification {
  return {
    id: ringCount > 1 ? `waiter:${callId}:r${ringCount}` : `waiter:${callId}`,
    kind: 'waiter',
    callId,
    ringCount,
    resolved,
    table: 'T1',
    title: ringCount > 1 ? `वेटर कॉल (रिमाइंडर #${ringCount}) — टेबल T1` : 'वेटर कॉल — टेबल T1',
    body: 'ध्यान दीजिए, टेबल T1 पर वेटर कॉल आया है',
    createdAt: receivedAt,
    read: resolved,
    eventAt: receivedAt,
    receivedAt,
  };
}

describe('AnnouncementToasts — top banner & regression fixes', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-04T12:00:00.000Z'));
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    mockState.notifications = [];
    mockState.settings = { soundOn: true, lang: 'hi', voiceName: null };
    mockState.voiceAvailable = true;
    mockState.gestured = true;
    mockState.pendingVoiceCount = 0;
    mockState.completedOrderIds = [];
    mockState.activeAnnouncementId = null;
    mockState.resolvingCallIds = {};
    mockState.resolveWaiterCall.mockReset().mockResolvedValue({ ok: true });
    mockState.enableSound.mockReset();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
  });

  it('renders order announcements at the TOP with prominent Table No and full order menu', () => {
    act(() => root.render(<AnnouncementToasts />));

    const arrival = new Date('2026-12-04T12:00:02.000Z').toISOString();
    mockState.notifications = [makeOrder('ord-1', arrival)];
    act(() => root.render(<AnnouncementToasts />));

    const stack = container.querySelector('[data-announcement-top-stack]');
    expect(stack).not.toBeNull();
    expect(stack?.className).toContain('top-3');
    expect(stack?.className).not.toContain('bottom-5');
    expect(stack?.className).toContain('print:hidden');
    expect(stack?.className).toContain('overflow-y-auto');
    expect(stack?.className).toContain('max-h-[calc(100dvh-3rem)]');

    const toast = container.querySelector('[data-announcement-toast="order:ord-1"]');
    expect(toast).not.toBeNull();
    expect(toast?.textContent).toContain('T4');
    expect(toast?.textContent).toContain('TH-1234');
    expect(toast?.textContent).toContain('6 items');
    expect(toast?.textContent).toContain('2×');
    expect(toast?.textContent).toContain('Paneer Tikka');
    expect(toast?.textContent).toContain('Half · Extra chutney');
    expect(toast?.textContent).toContain('3×');
    expect(toast?.textContent).toContain('Butter Naan');
    expect(toast?.textContent).toContain('1×');
    expect(toast?.textContent).toContain('Dal Makhani');
    expect(toast?.textContent).toContain('Less spicy, no onion');
    // Must NOT truncate order menu with line-clamp-2
    expect(toast?.innerHTML).not.toContain('line-clamp-2');
  });

  it('keeps an order banner beyond 15 seconds and removes it only after speech completes', () => {
    act(() => root.render(<AnnouncementToasts />));

    const arrival = new Date('2026-12-04T12:00:03.000Z').toISOString();
    mockState.notifications = [makeOrder('speech-bound', arrival)];
    act(() => root.render(<AnnouncementToasts />));

    mockState.activeAnnouncementId = 'order:speech-bound';
    act(() => root.render(<AnnouncementToasts />));
    expect(container.querySelector('[data-announcement-progress="active"]')?.textContent).toBe('Announcement in progress');

    act(() => vi.advanceTimersByTime(16_000));
    expect(container.querySelector('[data-announcement-toast="order:speech-bound"]')).not.toBeNull();

    mockState.completedOrderIds = ['speech-bound'];
    act(() => root.render(<AnnouncementToasts />));
    expect(container.querySelector('[data-announcement-toast="order:speech-bound"]')).toBeNull();
  });

  it('keeps every order banner in a burst visible until that order completes', () => {
    act(() => root.render(<AnnouncementToasts />));

    const arrival = new Date('2026-12-04T12:00:03.000Z').toISOString();
    mockState.notifications = ['burst-1', 'burst-2', 'burst-3', 'burst-4'].map((id) => makeOrder(id, arrival));
    act(() => root.render(<AnnouncementToasts />));

    for (const id of ['burst-1', 'burst-2', 'burst-3', 'burst-4']) {
      expect(container.querySelector(`[data-announcement-toast="order:${id}"]`)).not.toBeNull();
    }

    act(() => vi.advanceTimersByTime(16_000));
    expect(container.querySelectorAll('[data-announcement-kind="order"]')).toHaveLength(4);

    mockState.completedOrderIds = ['burst-1', 'burst-4'];
    act(() => root.render(<AnnouncementToasts />));
    expect(container.querySelector('[data-announcement-toast="order:burst-1"]')).toBeNull();
    expect(container.querySelector('[data-announcement-toast="order:burst-4"]')).toBeNull();
    expect(container.querySelector('[data-announcement-toast="order:burst-2"]')).not.toBeNull();
    expect(container.querySelector('[data-announcement-toast="order:burst-3"]')).not.toBeNull();
  });

  it('continues popping new banners even after the inbox reaches the 50-item cap', () => {
    const past = new Date('2026-12-04T11:30:00.000Z').toISOString();
    mockState.notifications = Array.from({ length: 50 }, (_, i) => makeOrder(`old-${i}`, past));
    act(() => root.render(<AnnouncementToasts />));
    // Persisted history must not replay on mount
    expect(container.querySelector('[data-announcement-toast]')).toBeNull();

    // 51st order arrives; length stays 50!
    const nowIso = new Date('2026-12-04T12:00:05.000Z').toISOString();
    mockState.notifications = [makeOrder('new-51', nowIso), ...mockState.notifications.slice(0, 49)];
    expect(mockState.notifications).toHaveLength(50);
    act(() => root.render(<AnnouncementToasts />));

    expect(container.querySelector('[data-announcement-toast="order:new-51"]')).not.toBeNull();
  });

  it('uses receivedAt so server clock skew does not hide fresh orders', () => {
    act(() => root.render(<AnnouncementToasts />));

    // Server createdAt is 2 minutes behind client clock, but receivedAt is after mount
    const skewedCreatedAt = new Date('2026-12-04T11:58:00.000Z').toISOString();
    const receivedAt = new Date('2026-12-04T12:00:03.000Z').toISOString();
    mockState.notifications = [makeOrder('skewed', receivedAt, skewedCreatedAt)];
    act(() => root.render(<AnnouncementToasts />));

    expect(container.querySelector('[data-announcement-toast="order:skewed"]')).not.toBeNull();
  });

  it('shows waiter call banner with Reminder badge and resolves directly via Mark attended', async () => {
    act(() => root.render(<AnnouncementToasts />));

    const arrival = new Date('2026-12-04T12:00:04.000Z').toISOString();
    const callId = '11111111-1111-4111-8111-111111111111';
    mockState.notifications = [makeWaiter(callId, arrival, 2)];
    act(() => root.render(<AnnouncementToasts />));

    const banner = container.querySelector(`[data-announcement-toast="waiter:${callId}:r2"]`);
    expect(banner).not.toBeNull();
    expect(banner?.textContent).toContain('T1');
    expect(banner?.textContent).toContain('Reminder #2');

    const attendBtn = Array.from(banner!.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Mark attended'),
    );
    expect(attendBtn).toBeDefined();

    await act(async () => {
      attendBtn?.click();
    });

    expect(mockState.resolveWaiterCall).toHaveBeenCalledWith(callId);
    expect(container.querySelector(`[data-announcement-toast="waiter:${callId}:r2"]`)).toBeNull();
  });

  it('auto-dismisses a waiter call banner when resolved on another screen', () => {
    act(() => root.render(<AnnouncementToasts />));
    const arrival = new Date('2026-12-04T12:00:04.000Z').toISOString();
    const callId = '22222222-2222-4222-8222-222222222222';
    mockState.notifications = [makeWaiter(callId, arrival, 1, false)];
    act(() => root.render(<AnnouncementToasts />));
    expect(container.querySelector(`[data-announcement-toast="waiter:${callId}"]`)).not.toBeNull();

    // Another tab resolves it
    mockState.notifications = [makeWaiter(callId, arrival, 1, true)];
    act(() => root.render(<AnnouncementToasts />));
    expect(container.querySelector(`[data-announcement-toast="waiter:${callId}"]`)).toBeNull();
  });

  it('surfaces the voice-unlock pill when audio is enabled but awaits a user gesture', () => {
    mockState.gestured = false;
    mockState.pendingVoiceCount = 2;
    act(() => root.render(<AnnouncementToasts offsetSidebar={false} />));

    const chip = container.querySelector<HTMLButtonElement>('[data-voice-unlock]');
    expect(chip).not.toBeNull();
    expect(chip?.textContent).toContain('2 pending voice alerts');

    act(() => chip?.click());
    expect(mockState.enableSound).toHaveBeenCalledTimes(1);
  });

  it('offers Mark attended directly inside the bell inbox dropdown for open waiter calls', async () => {
    const callId = '33333333-3333-4333-8333-333333333333';
    const arrival = new Date('2026-12-04T12:00:04.000Z').toISOString();
    mockState.notifications = [
      makeWaiter(callId, arrival, 1, false),
      makeWaiter('44444444-4444-4444-8444-444444444444', arrival, 1, true),
    ];
    act(() => root.render(<AnnouncementInbox />));
    act(() => container.querySelector<HTMLButtonElement>('button[aria-expanded]')?.click());

    const openRow = container.querySelector(`[data-notification-id="waiter:${callId}"]`);
    const resolvedRow = container.querySelector('[data-notification-id="waiter:44444444-4444-4444-8444-444444444444"]');
    expect(resolvedRow?.textContent).toContain('Attended');

    const attendBtn = Array.from(openRow!.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Mark attended'),
    );
    expect(attendBtn).toBeDefined();
    await act(async () => {
      attendBtn?.click();
    });
    expect(mockState.resolveWaiterCall).toHaveBeenCalledWith(callId);
  });
});

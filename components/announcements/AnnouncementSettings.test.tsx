// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

/**
 * The language picker is the only place a manager decides what the kitchen
 * hears, and it lives in the bell panel on every staff screen. These tests pin
 * the three-way choice (हिन्दी / Hinglish / English) and the sentence that
 * explains each one, because a wrong hint here is read as the wrong promise.
 *
 * The bell panel's "Clear all" is pinned here too: one press arms it, the
 * second wipes the list, so a greasy thumb at 8pm cannot empty the inbox.
 */

type InboxItem = {
  id: string;
  kind: 'order' | 'waiter';
  title: string;
  body: string;
  createdAt: number;
  read: boolean;
};

const settings = vi.hoisted(() => ({
  current: { soundOn: true, lang: 'hi' as string, voiceName: null as string | null },
  notifications: [] as InboxItem[],
  clearAll: vi.fn(),
}));

vi.mock('./GlobalAnnouncementProvider', () => ({
  useAnnouncementsOptional: () => ({
    settings: settings.current,
    setSettings: (patch: Partial<typeof settings.current>) => {
      settings.current = { ...settings.current, ...patch };
    },
    hindiVoices: [],
    englishVoices: [],
    voiceState: 'ready',
    voiceName: null,
    voiceAvailable: true,
    testVoice: () => {},
    enableSound: () => {},
    notifications: settings.notifications,
    unreadCount: settings.notifications.filter((n) => !n.read).length,
    markRead: () => {},
    markAllRead: () => {},
    clearAll: settings.clearAll,
    dismiss: () => {},
  }),
}));

const { AnnouncementSettings } = await import('./AnnouncementSettings');
const { AnnouncementInbox } = await import('./AnnouncementInbox');

describe('AnnouncementSettings', () => {
  beforeEach(() => {
    settings.current = { soundOn: true, lang: 'hi', voiceName: null };
  });

  it('offers exactly the three approved languages', () => {
    const html = renderToStaticMarkup(<AnnouncementSettings />);
    expect(html).toContain('aria-label="Announcement language"');
    expect(html).toContain('>हिन्दी<');
    expect(html).toContain('>Hinglish<');
    expect(html).toContain('>English<');
  });

  it('explains the Hinglish choice in the manager’s own terms', () => {
    settings.current = { soundOn: true, lang: 'hinglish', voiceName: null };
    const html = renderToStaticMarkup(<AnnouncementSettings />);
    expect(html).toContain('Hindi sentence, English dish names');
  });

  it('keeps the voice list on the Hindi family for Hinglish', () => {
    // A Hinglish sentence is Hindi speech with Latin dish names; the English
    // voice family would read the Devanagari half as silence.
    settings.current = { soundOn: true, lang: 'hinglish', voiceName: null };
    const html = renderToStaticMarkup(<AnnouncementSettings />);
    expect(html).not.toContain('English voice');
  });
});

describe('AnnouncementInbox clear-all', () => {
  let container: HTMLDivElement;
  let root: Root;

  const byLabel = (label: string) =>
    container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);

  beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    settings.notifications = [
      {
        id: 'n1',
        kind: 'order',
        title: 'New order · T3',
        body: '2× Hyderabadi Chicken Biryani',
        createdAt: Date.now(),
        read: false,
      },
    ];
    settings.clearAll.mockClear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => root.render(<AnnouncementInbox />));
    act(() => byLabel('Notifications, 1 unread')?.click());
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    settings.notifications = [];
  });

  it('arms on the first press and wipes only on the second', () => {
    const clear = byLabel('Clear all notifications');
    expect(clear?.textContent).toBe('Clear all');

    act(() => clear?.click());
    expect(settings.clearAll).not.toHaveBeenCalled();
    expect(byLabel('Confirm clear all notifications')?.textContent).toBe('Clear all?');

    act(() => byLabel('Confirm clear all notifications')?.click());
    expect(settings.clearAll).toHaveBeenCalledTimes(1);
  });

  it('hides clear-all when the inbox is empty', () => {
    settings.notifications = [];
    act(() => root.render(<AnnouncementInbox />));
    act(() => container.querySelector<HTMLButtonElement>('button[aria-expanded]')?.click());
    expect(byLabel('Clear all notifications')).toBeNull();
  });
});

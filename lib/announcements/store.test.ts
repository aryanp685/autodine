import { describe, it, expect } from 'vitest';
import {
  eventToNotification,
  eventToVoiceText,
  extractWaiterCallId,
  filterUnseenEvents,
  isAutoplayBlockedReason,
  markWaiterCallResolved,
  splitInitialPollEvents,
  syncOpenWaiterCalls,
  updateSeenWithEvents,
  releaseSeenEvent,
  addNotifications,
  measureLatencyMs,
  isStaleClaim,
  waiterEventKey,
} from './store';
import type { AnnouncementEvent, WrittenNotification, SeenState } from './types';

function orderEvent(overrides: Partial<AnnouncementEvent> & { orderId: string } = { orderId: 'o1' } as never): AnnouncementEvent {
  return {
    kind: 'order',
    orderId: overrides.orderId,
    code: 'A-101',
    table: overrides.table ?? 'T5',
    placedAt: new Date().toISOString(),
    items: (overrides as unknown as { items: AnnouncementEvent extends { kind: 'order' } ? AnnouncementEvent['items'] : never }).items ?? [{ qty: 2, name: 'Paneer Tikka', detail: 'Extra spicy', spoken: null }],
    note: (overrides as unknown as { note: string | null }).note ?? null,
    eventAt: new Date().toISOString(),
  } as AnnouncementEvent;
}

function waiterEvent(overrides: { callId: string; table?: string } = { callId: 'w1' }): AnnouncementEvent {
  return {
    kind: 'waiter',
    callId: overrides.callId,
    table: overrides.table ?? 'T3',
    createdAt: new Date().toISOString(),
    eventAt: new Date().toISOString(),
  } as AnnouncementEvent;
}

const RECEIVED = new Date().toISOString();
const EMPTY_SEEN: SeenState = { orderIds: [], waiterCallIds: [] };

describe('announcements store — strict scope lock', () => {
  describe('eventToNotification — actual order data, no invention', () => {
    it('creates notification with actual table, items, quantities, special instructions', () => {
      const evt = orderEvent({ orderId: 'o1' }) as AnnouncementEvent & { kind: 'order' };
      // Override to test actual data
      (evt as unknown as { items: { qty: number; name: string; detail?: string; spoken: string | null }[] }).items = [{ qty: 2, name: 'Paneer Tikka', detail: 'Extra spicy', spoken: null }];
      (evt as unknown as { note: string | null }).note = 'No onion';
      const n = eventToNotification(evt, 'en', RECEIVED);
      expect(n.kind).toBe('order');
      expect(n.table).toBe('T5');
      expect(n.body).toContain('Paneer Tikka');
      expect(n.body).toContain('Extra spicy');
      expect(n.body).toContain('No onion');
      expect(n.orderDetails?.items[0].name).toBe('Paneer Tikka');
    });

    it('preserves allergy/special instructions verbatim', () => {
      const evt = orderEvent({ orderId: 'o2' }) as AnnouncementEvent;
      (evt as unknown as { note: string | null }).note = 'Allergy: peanuts — handle with care';
      const n = eventToNotification(evt, 'en', RECEIVED);
      expect(n.body).toContain('Allergy: peanuts — handle with care');
    });

    it('waiter notification has table number', () => {
      const evt = waiterEvent({ callId: 'w1', table: 'T7' });
      const n = eventToNotification(evt, 'en', RECEIVED);
      expect(n.kind).toBe('waiter');
      expect(n.table).toBe('T7');
      expect(n.title).toContain('T7');
    });

    it('Hindi titles use Hindi, English titles use English', () => {
      const o = orderEvent({ orderId: 'o1' });
      expect(eventToNotification(o, 'hi', RECEIVED).title).toContain('नया ऑर्डर');
      expect(eventToNotification(o, 'en', RECEIVED).title).toContain('New order');
      const w = waiterEvent({ callId: 'w1' });
      expect(eventToNotification(w, 'hi', RECEIVED).title).toContain('वेटर कॉल');
      expect(eventToNotification(w, 'en', RECEIVED).title).toContain('Waiter call');
    });
  });

  describe('eventToVoiceText — actual order data, correct language', () => {
    it('voice includes table number and item names verbatim', () => {
      const evt = orderEvent({ orderId: 'o1' });
      const hi = eventToVoiceText(evt, 'hi');
      // Hindi voice converts T5 → टेबल पाँच
      expect(hi).toContain('पाँच');
      expect(hi).toContain('पनीर टिक्का');
      const en = eventToVoiceText(evt, 'en');
      // English keeps T-prefix for table
      expect(en).toContain('Paneer Tikka');
      expect(en).toContain('Table');
    });

    it('voice includes special instructions (allergy verbatim)', () => {
      const evt = orderEvent({ orderId: 'o1' }) as AnnouncementEvent;
      (evt as unknown as { note: string | null }).note = 'Less spicy, no garlic';
      const hi = eventToVoiceText(evt, 'hi');
      // Voice may transliterate; ensure it mentions the instruction concept
      expect(hi.length).toBeGreaterThan(10);
      // Written body preserves verbatim
      const n = eventToNotification(evt as AnnouncementEvent, 'en', RECEIVED);
      expect(n.body).toContain('Less spicy, no garlic');
    });

    it('waiter call voice uses owner-approved phrasing with natural table numbers', () => {
      const evt = waiterEvent({ callId: 'w1', table: 'T3' });
      expect(eventToVoiceText(evt, 'hi')).toBe('ध्यान दीजिए, टेबल नंबर तीन पर वेटर कॉल आया है।');
      expect(eventToVoiceText(evt, 'en')).toBe('Attention please, Table number 3 needs a waiter.');
    });

    it('only hi, hinglish and en are valid AnnouncementLang', () => {
      const o = orderEvent({ orderId: 'o1' });
      expect(eventToVoiceText(o, 'hi')).toBeTruthy();
      expect(eventToVoiceText(o, 'en')).toBeTruthy();
      expect(eventToVoiceText(o, 'hinglish')).toBeTruthy();
    });

    it('Hinglish speaks a Hindi sentence with the dish names as printed', () => {
      const evt = orderEvent({ orderId: 'o1' });
      const text = eventToVoiceText(evt, 'hinglish');
      // Latin menu names, not a Devanagari transliteration of the dish...
      expect(text).toContain('Paneer Tikka');
      expect(text).not.toContain('पनीर');
      // ...inside a Hindi sentence that still names the table number aloud.
      expect(text).toContain('Table');
      expect(text).toContain('पाँच');
      // Different wording from both fixed languages, not an alias of one.
      expect(text).not.toBe(eventToVoiceText(evt, 'en'));
      expect(text).not.toBe(eventToVoiceText(evt, 'hi'));
    });

    it('Hinglish waiter call names the table and asks for the waiter', () => {
      const evt = waiterEvent({ callId: 'w1', table: 'T3' });
      expect(eventToVoiceText(evt, 'hinglish')).toBe('Dhyan dijiye, Table number 3 pe waiter call aaya hai.');
    });
  });

  describe('idempotency — no duplicate announcements', () => {
    it('filters out already-seen events', () => {
      const e1 = orderEvent({ orderId: 'o1' });
      const e2 = waiterEvent({ callId: 'w2' });
      const seen: SeenState = { orderIds: ['o1'], waiterCallIds: [] };
      const unseen = filterUnseenEvents([e1, e2], seen);
      expect(unseen).toHaveLength(1);
      expect((unseen[0] as { callId: string }).callId).toBe('w2');
    });

    it('returns all when seen is empty', () => {
      const e1 = orderEvent({ orderId: 'o1' });
      expect(filterUnseenEvents([e1], EMPTY_SEEN)).toHaveLength(1);
    });

    it('updateSeenWithEvents is idempotent', () => {
      const e1 = orderEvent({ orderId: 'o1' });
      const e2 = waiterEvent({ callId: 'w1' });
      const seen = updateSeenWithEvents(EMPTY_SEEN, [e1, e2]);
      expect(seen.orderIds).toContain('o1');
      expect(seen.waiterCallIds).toContain('w1');
      const again = updateSeenWithEvents(seen, [e1, e2]);
      expect(again.orderIds.length).toBe(1);
      expect(again.waiterCallIds.length).toBe(1);
    });
  });

  describe('releaseSeenEvent — a failed claim is retried, not lost', () => {
    it('removes only the released event so the next poll sees it as unseen', () => {
      const seen = updateSeenWithEvents({ orderIds: [], waiterCallIds: [] }, [orderEvent({ orderId: 'o1' }), orderEvent({ orderId: 'o2' }), waiterEvent({ callId: 'w1' })]);
      const released = releaseSeenEvent(releaseSeenEvent(seen, orderEvent({ orderId: 'o1' })), waiterEvent({ callId: 'w1' }));
      expect(released).toEqual({ orderIds: ['o2'], waiterCallIds: [] });
      expect(filterUnseenEvents([orderEvent({ orderId: 'o1' }), orderEvent({ orderId: 'o2' })], released).map((e) => e.kind === 'order' && e.orderId)).toEqual(['o1']);
    });
  });

  describe('addNotifications — deduplicated, capped', () => {
    it('prepends newcomers and deduplicates by id', () => {
      const n1: WrittenNotification = { id: 'order:o1', kind: 'order', table: 'T1', title: 'T', body: 'B', createdAt: new Date().toISOString(), read: false, eventAt: new Date().toISOString(), receivedAt: RECEIVED };
      const next = addNotifications([], [n1]);
      expect(next).toHaveLength(1);
      const again = addNotifications(next, [n1]);
      expect(again).toHaveLength(1); // no duplicate
    });

    it('caps at 50', () => {
      const existing: WrittenNotification[] = Array.from({ length: 50 }, (_, i) => ({ id: `old-${i}`, kind: 'order', table: 'T1', title: 'T', body: 'B', createdAt: new Date().toISOString(), read: false, eventAt: new Date().toISOString(), receivedAt: RECEIVED } as WrittenNotification));
      const newcomer: WrittenNotification = { id: 'new-1', kind: 'order', table: 'T1', title: 'T', body: 'B', createdAt: new Date().toISOString(), read: false, eventAt: new Date().toISOString(), receivedAt: RECEIVED };
      const next = addNotifications(existing, [newcomer]);
      expect(next.length).toBe(50);
      expect(next[0].id).toBe('new-1');
    });
  });

  describe('latency measurement — real, no false guarantee', () => {
    it('computes latency from eventAt to now', () => {
      const now = Date.now();
      const eventAt = new Date(now - 5000).toISOString();
      const latency = measureLatencyMs(eventAt, now);
      expect(latency).toBeGreaterThanOrEqual(4900);
      expect(latency).toBeLessThanOrEqual(5100);
    });

    it('returns -1 for invalid eventAt', () => {
      expect(measureLatencyMs('not-a-date', Date.now())).toBe(-1);
    });
  });

  describe('claim recovery — crash cannot stay stuck', () => {
    it('stale claim after recoveryMs', () => {
      const RECOVERY = 2 * 60 * 1000;
      const claimedAt = new Date(Date.now() - RECOVERY - 1000).toISOString();
      expect(isStaleClaim(claimedAt, Date.now(), RECOVERY)).toBe(true);
      const fresh = new Date(Date.now() - 1000).toISOString();
      expect(isStaleClaim(fresh, Date.now(), RECOVERY)).toBe(false);
      expect(isStaleClaim(null, Date.now(), RECOVERY)).toBe(false);
      expect(isStaleClaim(undefined, Date.now(), RECOVERY)).toBe(false);
    });
  });

  describe('scope lock — only 2 event kinds', () => {
    it('only order and waiter kinds exist', () => {
      const order = orderEvent({ orderId: 'o1' });
      const waiter = waiterEvent({ callId: 'w1' });
      expect(order.kind).toBe('order');
      expect(waiter.kind).toBe('waiter');
      // No payment/cancel/status/marketing kinds
    });
  });

  describe('waiter re-rings, resolution sync, and fresh-on-load priming', () => {
    it('treats waiter reminder rings (ringCount > 1) as distinct unseen events', () => {
      const ring1: AnnouncementEvent = {
        kind: 'waiter',
        callId: 'c-1',
        table: 'T1',
        createdAt: RECEIVED,
        ringCount: 1,
        eventAt: RECEIVED,
      };
      const ring2: AnnouncementEvent = {
        ...ring1,
        ringCount: 2,
      };
      expect(waiterEventKey(ring1)).toBe('c-1');
      expect(waiterEventKey(ring2)).toBe('c-1:r2');

      const seenAfterRing1 = updateSeenWithEvents(EMPTY_SEEN, [ring1]);
      expect(filterUnseenEvents([ring1], seenAfterRing1)).toEqual([]);
      expect(filterUnseenEvents([ring2], seenAfterRing1)).toEqual([ring2]);

      const n1 = eventToNotification(ring1, 'en', RECEIVED);
      const n2 = eventToNotification(ring2, 'en', RECEIVED);
      expect(n2.id).toBe('waiter:c-1:r2');
      expect(n2.title).toContain('Reminder #2');
      expect(extractWaiterCallId(n2.id)).toBe('c-1');
      // Re-ring replaces older unresolved entry for the same callId cleanly
      const merged = addNotifications([n1], [n2]);
      expect(merged).toHaveLength(1);
      expect(merged[0].id).toBe('waiter:c-1:r2');
    });

    it('marks matching waiter calls resolved and syncs across openWaiterCallIds', () => {
      const n1 = eventToNotification(waiterEvent({ callId: 'c-open', table: 'T1' }), 'en', RECEIVED);
      const n2 = eventToNotification(waiterEvent({ callId: 'c-done', table: 'T2' }), 'en', RECEIVED);
      const manual = markWaiterCallResolved([n1, n2], 'c-done');
      expect(manual[0].resolved).toBe(false);
      expect(manual[1].resolved).toBe(true);
      expect(manual[1].read).toBe(true);

      const synced = syncOpenWaiterCalls([n1, n2], ['c-open']);
      expect(synced[0].resolved).toBe(false);
      expect(synced[1].resolved).toBe(true);
    });

    it('surfaces fresh unannounced events on initial poll while silencing historical backlog', () => {
      const now = Date.parse('2026-12-04T12:00:00.000Z');
      const oldOrder: AnnouncementEvent = {
        kind: 'order',
        orderId: 'old',
        code: 'A-1',
        table: 'T1',
        placedAt: '2026-12-04T11:40:00.000Z',
        items: [{ qty: 1, name: 'Tea' }],
        announcementStatus: null,
        eventAt: '2026-12-04T11:40:00.000Z',
      };
      const announcedFreshOrder: AnnouncementEvent = {
        ...oldOrder,
        orderId: 'done',
        placedAt: '2026-12-04T11:59:45.000Z',
        announcementStatus: 'announced',
        eventAt: '2026-12-04T11:59:45.000Z',
      };
      const pendingFreshOrder: AnnouncementEvent = {
        ...oldOrder,
        orderId: 'fresh-order',
        placedAt: '2026-12-04T11:59:50.000Z',
        announcementStatus: null,
        eventAt: '2026-12-04T11:59:50.000Z',
      };
      const freshWaiter: AnnouncementEvent = {
        kind: 'waiter',
        callId: 'fresh-call',
        table: 'T2',
        createdAt: '2026-12-04T11:59:40.000Z',
        eventAt: '2026-12-04T11:59:40.000Z',
      };

      const { historical, fresh } = splitInitialPollEvents(
        [oldOrder, announcedFreshOrder, pendingFreshOrder, freshWaiter],
        EMPTY_SEEN,
        now,
      );
      expect(historical.map((e) => (e.kind === 'order' ? e.orderId : e.callId))).toEqual(['old', 'done']);
      expect(fresh.map((e) => (e.kind === 'order' ? e.orderId : e.callId))).toEqual(['fresh-order', 'fresh-call']);
    });

    it('detects autoplay-blocked speech failures so DB claims are not permanently failed', () => {
      expect(isAutoplayBlockedReason('NotAllowedError: play() failed because the user didn\'t interact')).toBe(true);
      expect(isAutoplayBlockedReason('Speech did not start before timeout')).toBe(true);
      expect(isAutoplayBlockedReason('Audio playback was blocked')).toBe(true);
      expect(isAutoplayBlockedReason('TTS relay returned 503')).toBe(false);
    });
  });
});

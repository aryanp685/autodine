'use client';

/**
 * Global Announcement Provider
 *
 * MANDATORY: Voice + written notifications on EVERY staff page, not just kitchen.
 * - Mounted in StaffShell (layout) and StandaloneAnnouncementHost (/dashboard/display,
 *   /bill/*, /invoice/*), persisting across route changes inside the same layout
 * - Single polling listener per tab (no duplicates per page)
 * - Idempotent via seen-set (per restaurant, per event / waiter ring)
 * - Never burns cross-device DB claims before browser audio is unlocked
 * - Continues polling even when the browser tab is hidden (background tab)
 * - Lets staff mark waiter calls attended directly from any screen
 */

import { createContext, useContext, useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { usePathname } from 'next/navigation';
import {
  claimKitchenOrderAnnouncementAction,
  claimTableWaiterCallAnnouncementAction,
  recordKitchenAnnouncementResultAction,
  recordTableWaiterCallAnnouncementAction,
  resolveTableWaiterCallAction,
} from '@/app/(staff)/kitchen/actions';
import { createAnnounceQueue, type AnnounceQueue } from '@/lib/announce';
import {
  browserSpeechEnv,
  createChime,
  createKitchenSpeech,
  type SpeechEngine,
} from '@/lib/speech';
import { createServerSpeech } from '@/lib/server-speech';
import { browserServerSpeechEnv } from '@/lib/server-speech-browser';
import { createDualSpeech } from '@/lib/dual-speech';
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
  waiterEventKey,
} from '@/lib/announcements/store';
import type {
  AnnouncementCapabilities,
  AnnouncementEvent,
  AnnouncementEventsResponse,
  AnnouncementSettings,
  WrittenNotification,
  SeenState,
} from '@/lib/announcements/types';
import {
  DEFAULT_SETTINGS,
  SETTINGS_KEY,
  SEEN_KEY,
  NOTIFICATIONS_KEY,
  POLL_INTERVAL_MS,
  MAX_NOTIFICATIONS,
} from '@/lib/announcements/types';

const PENDING_VOICE_MAX_AGE_MS = 5 * 60 * 1000;
const PENDING_VOICE_MAX_ITEMS = 12;

type PendingVoiceEntry = {
  voiceKey: string;
  event: AnnouncementEvent;
  /** True when this tab already won the DB claim but autoplay blocked playback. */
  alreadyClaimed: boolean;
  queuedAt: number;
};

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------

export type AnnouncementContextValue = {
  /** Written notifications inbox */
  notifications: WrittenNotification[];
  unreadCount: number;
  /** Mark as read */
  markRead: (id: string) => void;
  markAllRead: () => void;
  dismiss: (id: string) => void;
  clearAll: () => void;
  /** Waiter-call resolution directly from toast banner or bell inbox */
  resolveWaiterCall: (callId: string) => Promise<{ ok: boolean; error?: string }>;
  resolvingCallIds: Record<string, boolean>;
  openWaiterCallIds: string[];
  /** Count of fresh announcements waiting for a user gesture to unlock audio */
  pendingVoiceCount: number;
  /** Settings */
  settings: AnnouncementSettings;
  setSettings: (next: Partial<AnnouncementSettings>) => void;
  /** Order ids whose kitchen voice announcement has finished successfully. */
  completedOrderIds: string[];
  /** Queue key currently being spoken, e.g. `order:<uuid>`. */
  activeAnnouncementId: string | null;
  /** Voice state */
  voiceAvailable: boolean;
  voiceName: string | null;
  hindiVoices: { name: string; lang: string }[];
  englishVoices: { name: string; lang: string }[];
  voiceState: 'starting' | 'ready' | 'no-voice';
  /** Controls */
  testVoice: (text?: string) => void;
  enableSound: () => void;
  /** For UI: last announcement info */
  lastAnnouncement: string | null;
  speaking: boolean;
  gestured: boolean;
};

const AnnouncementContext = createContext<AnnouncementContextValue | null>(null);

export function useAnnouncements(): AnnouncementContextValue {
  const ctx = useContext(AnnouncementContext);
  if (!ctx) throw new Error('useAnnouncements must be used within GlobalAnnouncementProvider');
  return ctx;
}

/** Safe optional hook for components that may render outside the provider (tests, demo) */
export function useAnnouncementsOptional(): AnnouncementContextValue | null {
  return useContext(AnnouncementContext);
}

// ---------------------------------------------------------------------------
// Storage helpers
// ---------------------------------------------------------------------------

function readSettings(restaurantId: string | null): AnnouncementSettings {
  if (!restaurantId) return { ...DEFAULT_SETTINGS };
  try {
    const raw = localStorage.getItem(SETTINGS_KEY(restaurantId));
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AnnouncementSettings>;
      return {
        soundOn: typeof parsed.soundOn === 'boolean' ? parsed.soundOn : DEFAULT_SETTINGS.soundOn,
        lang:
          parsed.lang === 'en' || parsed.lang === 'hi' || parsed.lang === 'hinglish'
            ? parsed.lang
            : DEFAULT_SETTINGS.lang,
        voiceName: typeof parsed.voiceName === 'string' ? parsed.voiceName : null,
      };
    }
  } catch {}
  return { ...DEFAULT_SETTINGS };
}

function writeSettings(restaurantId: string | null, s: AnnouncementSettings) {
  if (!restaurantId) return;
  try {
    localStorage.setItem(SETTINGS_KEY(restaurantId), JSON.stringify(s));
  } catch {}
}

function readSeen(restaurantId: string | null): SeenState {
  if (!restaurantId) return { orderIds: [], waiterCallIds: [] };
  try {
    const raw = sessionStorage.getItem(SEEN_KEY(restaurantId));
    if (raw) {
      const parsed = JSON.parse(raw) as SeenState;
      if (Array.isArray(parsed.orderIds) && Array.isArray(parsed.waiterCallIds)) return parsed;
    }
  } catch {}
  return { orderIds: [], waiterCallIds: [] };
}

function writeSeen(restaurantId: string | null, seen: SeenState) {
  if (!restaurantId) return;
  try {
    sessionStorage.setItem(SEEN_KEY(restaurantId), JSON.stringify(seen));
  } catch {}
}

function readNotifications(restaurantId: string | null): WrittenNotification[] {
  if (!restaurantId) return [];
  try {
    const raw = localStorage.getItem(NOTIFICATIONS_KEY(restaurantId));
    if (raw) {
      const parsed = JSON.parse(raw) as WrittenNotification[];
      if (Array.isArray(parsed)) return parsed.slice(0, MAX_NOTIFICATIONS);
    }
  } catch {}
  return [];
}

function writeNotifications(restaurantId: string | null, list: WrittenNotification[]) {
  if (!restaurantId) return;
  try {
    localStorage.setItem(NOTIFICATIONS_KEY(restaurantId), JSON.stringify(list.slice(0, MAX_NOTIFICATIONS)));
  } catch {}
}

function voiceKeyForEvent(event: AnnouncementEvent): string {
  return event.kind === 'order' ? `order:${event.orderId}` : `waiter:${waiterEventKey(event)}`;
}

function fireBackgroundNotification(n: WrittenNotification) {
  if (typeof document === 'undefined' || !document.hidden) return;
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  try {
    if (window.Notification.permission !== 'granted') return;
    const notice = new window.Notification(n.title, {
      body: n.body,
      tag: n.id,
    });
    notice.onclick = () => {
      try {
        window.focus();
      } catch {}
      notice.close();
    };
  } catch {
    // Ignore unsupported mobile Notification constructor restrictions
  }
}

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------

export function GlobalAnnouncementProvider({
  restaurantId,
  children,
}: {
  restaurantId: string | null;
  children: React.ReactNode;
}) {
  void usePathname(); // keep provider subscribed across App Router transitions

  const isStaffRoute = restaurantId !== null;

  // Settings (per-restaurant)
  const [settings, setSettingsState] = useState<AnnouncementSettings>({ ...DEFAULT_SETTINGS });

  useEffect(() => {
    setSettingsState(readSettings(restaurantId));
  }, [restaurantId]);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const setSettings = useCallback(
    (next: Partial<AnnouncementSettings>) => {
      setSettingsState((prev) => {
        const updated = { ...prev, ...next };
        writeSettings(restaurantId, updated);
        return updated;
      });
    },
    [restaurantId],
  );

  // Notifications inbox (loaded post-mount to match SSR markup)
  const [notifications, setNotifications] = useState<WrittenNotification[]>([]);
  const [openWaiterCallIds, setOpenWaiterCallIds] = useState<string[]>([]);
  const [resolvingCallIds, setResolvingCallIds] = useState<Record<string, boolean>>({});
  const [pendingVoiceCount, setPendingVoiceCount] = useState(0);
  const [completedOrderIds, setCompletedOrderIds] = useState<string[]>([]);
  const completedOrderIdsRef = useRef<Set<string>>(new Set());
  const [activeAnnouncementId, setActiveAnnouncementId] = useState<string | null>(null);

  const markOrderAnnouncementCompleted = useCallback((orderId: string) => {
    if (!orderId || completedOrderIdsRef.current.has(orderId)) return;
    const next = [...completedOrderIdsRef.current, orderId].slice(-MAX_NOTIFICATIONS);
    completedOrderIdsRef.current = new Set(next);
    setCompletedOrderIds(next);
  }, []);

  useEffect(() => {
    setNotifications(readNotifications(restaurantId));
    setOpenWaiterCallIds([]);
    setResolvingCallIds({});
    completedOrderIdsRef.current = new Set();
    setCompletedOrderIds([]);
    setActiveAnnouncementId(null);
  }, [restaurantId]);

  const addToInbox = useCallback(
    (incoming: WrittenNotification[]) => {
      if (incoming.length === 0) return;
      setNotifications((prev) => {
        const next = addNotifications(prev, incoming);
        writeNotifications(restaurantId, next);
        return next;
      });
    },
    [restaurantId],
  );

  const markRead = useCallback(
    (id: string) => {
      setNotifications((prev) => {
        const next = prev.map((n) => (n.id === id ? { ...n, read: true } : n));
        writeNotifications(restaurantId, next);
        return next;
      });
    },
    [restaurantId],
  );

  const markAllRead = useCallback(() => {
    setNotifications((prev) => {
      const next = prev.map((n) => ({ ...n, read: true }));
      writeNotifications(restaurantId, next);
      return next;
    });
  }, [restaurantId]);

  const dismiss = useCallback(
    (id: string) => {
      setNotifications((prev) => {
        const next = prev.filter((n) => n.id !== id);
        writeNotifications(restaurantId, next);
        return next;
      });
    },
    [restaurantId],
  );

  const clearAll = useCallback(() => {
    setNotifications([]);
    writeNotifications(restaurantId, []);
  }, [restaurantId]);

  const resolveWaiterCall = useCallback(
    async (callId: string): Promise<{ ok: boolean; error?: string }> => {
      if (!callId) return { ok: false, error: 'Missing waiter call id.' };
      setResolvingCallIds((prev) => ({ ...prev, [callId]: true }));
      try {
        const result = await resolveTableWaiterCallAction(callId);
        const alreadyCleared = !result.ok && Boolean(result.error?.toLowerCase().includes('already cleared'));
        if (result.ok || alreadyCleared) {
          setNotifications((prev) => {
            const next = markWaiterCallResolved(prev, callId);
            if (next !== prev) writeNotifications(restaurantId, next);
            return next;
          });
          setOpenWaiterCallIds((prev) => prev.filter((id) => id !== callId));
          // Drop any pending unplayed voice reminders for this cleared call
          const remaining = pendingVoiceRef.current.filter(
            (entry) => !(entry.event.kind === 'waiter' && entry.event.callId === callId),
          );
          if (remaining.length !== pendingVoiceRef.current.length) {
            pendingVoiceRef.current = remaining;
            setPendingVoiceCount(remaining.length);
          }
          return { ok: true };
        }
        return result;
      } catch {
        return { ok: false, error: 'Could not reach the restaurant. Please try again.' };
      } finally {
        setResolvingCallIds((prev) => {
          const next = { ...prev };
          delete next[callId];
          return next;
        });
      }
    },
    [restaurantId],
  );

  const unreadCount = useMemo(() => notifications.filter((n) => !n.read).length, [notifications]);

  // Voice engine state
  const [voiceAvailable, setVoiceAvailable] = useState(false);
  const [voiceName, setVoiceName] = useState<string | null>(null);
  const [hindiVoices, setHindiVoices] = useState<{ name: string; lang: string }[]>([]);
  const [englishVoices, setEnglishVoices] = useState<{ name: string; lang: string }[]>([]);
  const [voiceState, setVoiceState] = useState<'starting' | 'ready' | 'no-voice'>('starting');
  const [speaking, setSpeaking] = useState(false);
  const [lastAnnouncement, setLastAnnouncement] = useState<string | null>(null);
  const [gestured, setGestured] = useState(false);

  const gesturedRef = useRef(false);
  const autoplayBlockedRef = useRef(false);
  const speechRef = useRef<SpeechEngine | null>(null);
  const queueRef = useRef<AnnounceQueue | null>(null);
  const seenRef = useRef<SeenState>(readSeen(restaurantId));
  const primedRef = useRef(false);
  const activeRestaurantRef = useRef<string | null | undefined>(undefined);
  const notificationIdsRef = useRef<Set<string>>(new Set());
  const spokenEventKeysRef = useRef<Set<string>>(new Set());
  const eventAtByVoiceKeyRef = useRef<Map<string, string>>(new Map());
  const eventByVoiceKeyRef = useRef<Map<string, AnnouncementEvent>>(new Map());
  const serverClockOffsetMsRef = useRef(0);
  const pendingVoiceRef = useRef<PendingVoiceEntry[]>([]);
  const capabilitiesRef = useRef<AnnouncementCapabilities>({
    canClaimOrders: true,
    canClaimWaiterCalls: true,
  });

  // Check browser user activation once after mount (avoids SSR mismatch)
  useEffect(() => {
    if (!isStaffRoute) return;
    const ua =
      typeof navigator !== 'undefined'
        ? (navigator as Navigator & { userActivation?: { hasBeenActive?: boolean } }).userActivation
        : undefined;
    if (ua?.hasBeenActive) {
      gesturedRef.current = true;
      setGestured(true);
    }
  }, [isStaffRoute]);

  const queuePendingVoice = useCallback((event: AnnouncementEvent, alreadyClaimed: boolean) => {
    const now = Date.now();
    const voiceKey = voiceKeyForEvent(event);
    const fresh = pendingVoiceRef.current.filter(
      (entry) => now - entry.queuedAt <= PENDING_VOICE_MAX_AGE_MS && entry.voiceKey !== voiceKey,
    );
    fresh.push({ voiceKey, event, alreadyClaimed, queuedAt: now });
    pendingVoiceRef.current = fresh.slice(-PENDING_VOICE_MAX_ITEMS);
    setPendingVoiceCount(pendingVoiceRef.current.length);
  }, []);

  const claimAndSpeak = useCallback(
    async (
      event: AnnouncementEvent,
      options: { alreadyClaimed?: boolean; onClaimError?: () => void } = {},
    ) => {
      const voiceKey = voiceKeyForEvent(event);
      if (spokenEventKeysRef.current.has(voiceKey)) return;
      if (!settingsRef.current.soundOn) return;

      const queue = queueRef.current;
      const engine = speechRef.current;
      if (!queue || !engine) return;

      // Respect role capability so cashier/waiter tabs do not spin in failed order-claim loops
      if (event.kind === 'order' && !capabilitiesRef.current.canClaimOrders) return;
      if (event.kind === 'waiter' && !capabilitiesRef.current.canClaimWaiterCalls) return;

      // Once the browser reports autoplay blocked, queue voice locally instead of
      // burning cross-device DB claims until the user taps or presses a key.
      // Before any block is observed, try speaking optimistically so kiosks,
      // Chrome high-MEI tablets, and automated browsers announce automatically.
      if (autoplayBlockedRef.current) {
        queuePendingVoice(event, Boolean(options.alreadyClaimed));
        return;
      }

      if (!engine.available()) {
        queuePendingVoice(event, Boolean(options.alreadyClaimed));
        return;
      }

      let claimed = Boolean(options.alreadyClaimed);
      if (!claimed) {
        try {
          if (event.kind === 'order') {
            const result = await claimKitchenOrderAnnouncementAction(event.orderId);
            if (!result.ok) {
              options.onClaimError?.();
              return;
            }
            claimed = result.claimed;
          } else {
            const result = await claimTableWaiterCallAnnouncementAction(event.callId);
            if (!result.ok) {
              options.onClaimError?.();
              return;
            }
            claimed = result.claimed;
          }
        } catch {
          options.onClaimError?.();
          return;
        }
      }

      if (!claimed) return;

      const voiceText = eventToVoiceText(event, settingsRef.current.lang);
      spokenEventKeysRef.current.add(voiceKey);
      eventAtByVoiceKeyRef.current.set(voiceKey, event.eventAt);
      eventByVoiceKeyRef.current.set(voiceKey, event);

      const claimLatency = measureLatencyMs(event.eventAt, Date.now() + serverClockOffsetMsRef.current);
      if (claimLatency >= 0) {
        console.log(`[announcement] event-to-speaker-claim: ${claimLatency}ms for ${voiceKey}`);
        if (claimLatency > 10000) {
          console.warn(`[announcement] high event-to-speaker-claim latency: ${claimLatency}ms for ${voiceKey}`);
        }
      }

      const pushResult = queue.push(voiceKey, voiceText, 'order');
      if (pushResult !== 'queued') {
        spokenEventKeysRef.current.delete(voiceKey);
        eventAtByVoiceKeyRef.current.delete(voiceKey);
        eventByVoiceKeyRef.current.delete(voiceKey);
      }
    },
    [queuePendingVoice],
  );

  const flushPendingVoice = useCallback(() => {
    if (autoplayBlockedRef.current || !settingsRef.current.soundOn) return;
    const now = Date.now();
    const batch = pendingVoiceRef.current.filter(
      (entry) => now - entry.queuedAt <= PENDING_VOICE_MAX_AGE_MS,
    );
    pendingVoiceRef.current = [];
    setPendingVoiceCount(0);
    if (batch.length === 0) return;

    void (async () => {
      for (const entry of batch) {
        if (autoplayBlockedRef.current || !settingsRef.current.soundOn) {
          queuePendingVoice(entry.event, entry.alreadyClaimed);
          continue;
        }
        await claimAndSpeak(entry.event, { alreadyClaimed: entry.alreadyClaimed });
      }
    })();
  }, [claimAndSpeak, queuePendingVoice]);

  // Initialize speech engine ONCE per restaurant
  useEffect(() => {
    if (!isStaffRoute || !restaurantId) {
      speechRef.current = null;
      queueRef.current = null;
      return;
    }

    if (activeRestaurantRef.current !== restaurantId) {
      activeRestaurantRef.current = restaurantId;
      seenRef.current = readSeen(restaurantId);
      primedRef.current = false;
      spokenEventKeysRef.current = new Set();
      eventByVoiceKeyRef.current = new Map();
      eventAtByVoiceKeyRef.current = new Map();
      pendingVoiceRef.current = [];
      setPendingVoiceCount(0);
      notificationIdsRef.current = new Set(readNotifications(restaurantId).map((n) => n.id));
    }

    const chime = createChime();
    const serverEngine = createServerSpeech(browserServerSpeechEnv(chime));
    const browserEngine = createKitchenSpeech(browserSpeechEnv(chime));
    const dualEngine = createDualSpeech(serverEngine, browserEngine);
    speechRef.current = dualEngine;

    const VOICE_WAIT_MS = 5000;
    let settled = false;

    const resolveVoice = () => {
      dualEngine.refreshVoices();
      const lang = settingsRef.current.lang;
      dualEngine.setTargetFamily(lang === 'en' ? 'en' : 'hi');
      // Female-only (2026-12-05): no stored voice preference is applied.
      dualEngine.setVoiceName(null);
      const available = dualEngine.available();
      const name = dualEngine.voiceName();
      const hiVoices = dualEngine.hindiVoices().map((v) => ({ name: v.name, lang: v.lang }));
      const enVoices = dualEngine.englishVoices().map((v) => ({ name: v.name, lang: v.lang }));

      setHindiVoices(hiVoices);
      setEnglishVoices(enVoices);
      setVoiceAvailable(available);
      setVoiceName(name);

      if (name) {
        setVoiceState('ready');
        settled = true;
      } else if (dualEngine.unavailable()) {
        setVoiceState('no-voice');
        settled = true;
      }
    };

    resolveVoice();

    const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined;
    synth?.addEventListener?.('voiceschanged', resolveVoice);

    const giveUp = setTimeout(() => {
      if (settled) return;
      resolveVoice();
      if (!settled) {
        setVoiceState('no-voice');
        settled = true;
      }
    }, VOICE_WAIT_MS);

    const queue = createAnnounceQueue(
      {
        speak(text, onEnd, onStart) {
          const engine = speechRef.current;
          const s = settingsRef.current;
          if (!s.soundOn) {
            onEnd({ status: 'failed', reason: 'Sound is off', completedSegments: 0, totalSegments: 1 });
            return;
          }
          if (!engine || !engine.available()) {
            onEnd({ status: 'failed', reason: 'No voice available', completedSegments: 0, totalSegments: 1 });
            return;
          }
          try {
            engine.speak(text, onEnd, onStart);
          } catch (err) {
            onEnd({
              status: 'failed',
              reason: err instanceof Error ? err.message : 'Speech engine error',
              completedSegments: 0,
              totalSegments: 1,
            });
          }
        },
      },
      {
        onBegin(entry) {
          setSpeaking(true);
          setActiveAnnouncementId(entry.key);
          setLastAnnouncement(entry.text);
        },
        onStart(entry) {
          const eventAt = eventAtByVoiceKeyRef.current.get(entry.key);
          if (!eventAt) return;
          const audioStartLatency = measureLatencyMs(eventAt, Date.now() + serverClockOffsetMsRef.current);
          if (audioStartLatency >= 0) {
            console.log(`[announcement] event-to-audio-start: ${audioStartLatency}ms for ${entry.key}`);
            if (audioStartLatency > 10000) {
              console.warn(`[announcement] high event-to-audio-start latency: ${audioStartLatency}ms for ${entry.key}`);
            }
          }
        },
        onResult(entry, outcome) {
          const eventAt = eventAtByVoiceKeyRef.current.get(entry.key);
          if (eventAt) {
            const outcomeLatency = measureLatencyMs(eventAt, Date.now() + serverClockOffsetMsRef.current);
            if (outcomeLatency >= 0) {
              console.log(`[announcement] event-to-speech-outcome: ${outcomeLatency}ms for ${entry.key} status=${outcome.status}`);
              if (outcomeLatency > 10000) {
                console.warn(`[announcement] high event-to-speech-outcome latency: ${outcomeLatency}ms for ${entry.key}`);
              }
            }
            eventAtByVoiceKeyRef.current.delete(entry.key);
          }

          const originalEvent = eventByVoiceKeyRef.current.get(entry.key);
          eventByVoiceKeyRef.current.delete(entry.key);

          const orderId = entry.key.startsWith('order:') ? entry.key.slice(6) : null;
          const waiterId = extractWaiterCallId(entry.key);

          if (outcome.status === 'completed') {
            autoplayBlockedRef.current = false;
            if (!gesturedRef.current) {
              gesturedRef.current = true;
              setGestured(true);
            }
            if (orderId) {
              markOrderAnnouncementCompleted(orderId);
              void recordKitchenAnnouncementResultAction({
                orderId,
                status: 'announced',
              }).catch(() => undefined);
            } else if (waiterId) {
              void recordTableWaiterCallAnnouncementAction({
                callId: waiterId,
                status: 'announced',
              }).catch(() => undefined);
            }
          } else if (outcome.status === 'failed') {
            // If browser autoplay policy blocked playback, do NOT permanently fail
            // the announcement in DB: re-arm the gesture unlock and replay on next tap.
            if (originalEvent && isAutoplayBlockedReason(outcome.reason)) {
              spokenEventKeysRef.current.delete(entry.key);
              autoplayBlockedRef.current = true;
              gesturedRef.current = false;
              setGestured(false);
              queuePendingVoice(originalEvent, true);
              return;
            }

            if (orderId) {
              void recordKitchenAnnouncementResultAction({
                orderId,
                status: 'failed',
                failureReason: outcome.reason,
              }).catch(() => undefined);
            } else if (waiterId) {
              void recordTableWaiterCallAnnouncementAction({
                callId: waiterId,
                status: 'failed',
                failureReason: outcome.reason,
              }).catch(() => undefined);
            }
          }
        },
        onIdle() {
          setSpeaking(false);
          setActiveAnnouncementId(null);
        },
      },
    );
    queueRef.current = queue;

    return () => {
      clearTimeout(giveUp);
      synth?.removeEventListener?.('voiceschanged', resolveVoice);
      queue.dispose();
      dualEngine.cancel();
      speechRef.current = null;
      queueRef.current = null;
    };
  }, [restaurantId, isStaffRoute, queuePendingVoice, markOrderAnnouncementCompleted]);

  // React to settings changes: update engine
  useEffect(() => {
    const engine = speechRef.current;
    if (!engine) return;
    engine.setTargetFamily(settings.lang === 'en' ? 'en' : 'hi');
    // Female-only: a stored voice name is never applied.
    engine.setVoiceName(null);
    setVoiceName(engine.voiceName());
    setHindiVoices(engine.hindiVoices().map((v) => ({ name: v.name, lang: v.lang })));
    setEnglishVoices(engine.englishVoices().map((v) => ({ name: v.name, lang: v.lang })));
    setVoiceAvailable(engine.available());
  }, [settings.lang, settings.voiceName]);

  // Browser autoplay unlock: re-arms automatically if playback ever reports blocked
  useEffect(() => {
    if (!isStaffRoute || gestured) return;
    const unlock = () => {
      autoplayBlockedRef.current = false;
      gesturedRef.current = true;
      setGestured(true);
      speechRef.current?.refreshVoices();
      flushPendingVoice();
    };
    window.addEventListener('pointerdown', unlock, { once: true, passive: true });
    window.addEventListener('click', unlock, { once: true, passive: true });
    window.addEventListener('keydown', unlock, { once: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('click', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [isStaffRoute, gestured, flushPendingVoice]);

  // Enable sound via explicit button press (Settings toggle or unlock chip)
  const enableSound = useCallback(() => {
    autoplayBlockedRef.current = false;
    gesturedRef.current = true;
    setGestured(true);
    setSettings({ soundOn: true });
    speechRef.current?.refreshVoices();
    // Flush after updating settingsRef synchronously so pending alerts speak immediately
    settingsRef.current = { ...settingsRef.current, soundOn: true };
    flushPendingVoice();
  }, [setSettings, flushPendingVoice]);

  // Test voice: speak a sample sentence with current settings
  const testVoice = useCallback((text?: string) => {
    autoplayBlockedRef.current = false;
    gesturedRef.current = true;
    setGestured(true);
    const lang = settingsRef.current.lang;
    const sample =
      text ??
      (lang === 'hi'
        ? 'ध्यान दीजिए, टेबल नंबर एक पर वेटर कॉल आया है।'
        : lang === 'hinglish'
          ? 'Dhyan dijiye, Table number 1 pe waiter call aaya hai.'
          : 'Attention please, Table number 1 needs a waiter.');
    const engine = speechRef.current;
    if (!engine) return;
    const queue = queueRef.current;
    if (queue) {
      queue.push(`test:${Date.now()}`, sample, 'order');
    } else {
      engine.speak(sample, () => {});
    }
  }, []);

  // Global polling across active AND background tabs
  useEffect(() => {
    if (!isStaffRoute || !restaurantId) return;

    let stopped = false;
    let inFlight = false;
    let pollTimer: ReturnType<typeof setInterval> | null = null;

    const deliverEvents = async (toDeliver: AnnouncementEvent[]) => {
      if (toDeliver.length === 0) return;

      // Reserve unseen in seen-set BEFORE async claim attempts
      const reservedSeen = updateSeenWithEvents(seenRef.current, toDeliver);
      seenRef.current = reservedSeen;
      writeSeen(restaurantId, reservedSeen);

      const releaseReservation = (event: AnnouncementEvent) => {
        const next = releaseSeenEvent(seenRef.current, event);
        seenRef.current = next;
        writeSeen(restaurantId, next);
      };

      const receivedAt = new Date().toISOString();
      const lang = settingsRef.current.lang;
      const notificationsToAdd: WrittenNotification[] = [];

      // Always add written notifications immediately (BEFORE awaiting DB voice claims)
      // so the top banner pops instantaneously on every open staff screen.
      for (const event of toDeliver) {
        const notification = eventToNotification(event, lang, receivedAt);
        if (!notificationIdsRef.current.has(notification.id)) {
          const deliveryLatency = measureLatencyMs(event.eventAt, Date.now() + serverClockOffsetMsRef.current);
          if (deliveryLatency >= 0) {
            console.log(`[announcement] event-to-notification: ${deliveryLatency}ms for ${notification.id}`);
            if (deliveryLatency > 10000) {
              console.warn(`[announcement] high event-to-notification latency: ${deliveryLatency}ms for ${notification.id}`);
            }
          }
          notificationIdsRef.current.add(notification.id);
          notificationsToAdd.push(notification);
        }
      }

      if (notificationsToAdd.length > 0) {
        addToInbox(notificationsToAdd);
        for (const n of notificationsToAdd) {
          fireBackgroundNotification(n);
        }
      }

      // Trigger voice announcements sequentially to preserve order & claim election
      for (const event of toDeliver) {
        if (stopped) return;
        await claimAndSpeak(event, {
          onClaimError: () => releaseReservation(event),
        });
      }
    };

    const poll = async () => {
      if (stopped || inFlight) return;
      inFlight = true;

      try {
        const requestStartedAtMs = Date.now();
        const requestStartedMonotonicMs = typeof performance === 'undefined'
          ? requestStartedAtMs
          : performance.now();
        const res = await fetch('/api/staff/announcement-events', {
          headers: { 'Cache-Control': 'no-store' },
        });
        if (!res.ok) return;
        const data = (await res.json()) as AnnouncementEventsResponse;
        const responseReceivedAtMs = Date.now();
        const responseReceivedMonotonicMs = typeof performance === 'undefined'
          ? responseReceivedAtMs
          : performance.now();
        const serverTimeMs = Date.parse(data.serverTime);
        const serverRequestAtMs = Date.parse(data.requestAt);
        if (Number.isFinite(serverTimeMs)) {
          const roundTripMs = Math.max(0, responseReceivedMonotonicMs - requestStartedMonotonicMs);
          const serverProcessingMs = Number.isFinite(serverRequestAtMs)
            ? Math.max(0, serverTimeMs - serverRequestAtMs)
            : 0;
          const estimatedNetworkRoundTripMs = Math.max(0, roundTripMs - serverProcessingMs);
          // Calibrate away kitchen-tablet clock drift before comparing the
          // database's placed_at timestamp with client-side speech callbacks.
          serverClockOffsetMsRef.current = serverTimeMs + estimatedNetworkRoundTripMs / 2 - responseReceivedAtMs;
        }

        if (stopped) return;
        if (data.restaurantId !== restaurantId) return;

        if (data.capabilities) {
          capabilitiesRef.current = data.capabilities;
        }

        if (Array.isArray(data.openWaiterCallIds)) {
          const openIds = data.openWaiterCallIds;
          setOpenWaiterCallIds(openIds);
          setNotifications((prev) => {
            const synced = syncOpenWaiterCalls(prev, openIds);
            if (synced !== prev) writeNotifications(restaurantId, synced);
            return synced;
          });
        }

        const events = data.events ?? [];

        // The kitchen speaker records completion on the tenant-scoped order
        // row. Other staff screens see that narrow status in this feed and can
        // retire the matching banner without publishing raw order rows. Delay
        // retirement until after this poll has delivered its own new banner.
        const completedInFeed = events
          .filter((event): event is Extract<AnnouncementEvent, { kind: 'order' }> =>
            event.kind === 'order' && event.announcementStatus === 'announced',
          )
          .map((event) => event.orderId);

        // First load: silence historical backlog to prevent flooding on mount,
        // while still alerting on brand-new unannounced events (<90s old).
        if (!primedRef.current) {
          primedRef.current = true;
          if (events.length === 0) return;
          const serverNowMs = Date.parse(data.serverTime);
          const nowMs = Number.isNaN(serverNowMs) ? Date.now() : serverNowMs;
          const { historical, fresh } = splitInitialPollEvents(events, seenRef.current, nowMs);
          if (historical.length > 0) {
            const nextSeen = updateSeenWithEvents(seenRef.current, historical);
            seenRef.current = nextSeen;
            writeSeen(restaurantId, nextSeen);
          }
          if (fresh.length > 0) {
            // Fresh, still-unannounced orders are safe to speak on the first
            // poll: the database claim elects one kitchen speaker across
            // devices. Historical and already-announced orders were split out
            // above, so opening a staff screen cannot replay old tickets.
            await deliverEvents(fresh);
          }
          for (const orderId of completedInFeed) markOrderAnnouncementCompleted(orderId);
          return;
        }

        const unseen = filterUnseenEvents(events, seenRef.current);
        if (unseen.length > 0) await deliverEvents(unseen);
        for (const orderId of completedInFeed) markOrderAnnouncementCompleted(orderId);
      } catch {
        // Network error — polling continues on the next tick
      } finally {
        inFlight = false;
      }
    };

    // Quick initial poll so newly opened screens catch live orders fast
    const initialDelay = setTimeout(() => void poll(), 400);
    pollTimer = setInterval(() => void poll(), POLL_INTERVAL_MS);

    const onVisible = () => {
      if (!document.hidden) void poll();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);

    return () => {
      stopped = true;
      clearTimeout(initialDelay);
      if (pollTimer) clearInterval(pollTimer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [restaurantId, isStaffRoute, addToInbox, claimAndSpeak, markOrderAnnouncementCompleted]);

  const value = useMemo<AnnouncementContextValue>(
    () => ({
      notifications,
      unreadCount,
      markRead,
      markAllRead,
      dismiss,
      clearAll,
      resolveWaiterCall,
      resolvingCallIds,
      openWaiterCallIds,
      pendingVoiceCount,
      completedOrderIds,
      activeAnnouncementId,
      settings,
      setSettings,
      voiceAvailable,
      voiceName,
      hindiVoices,
      englishVoices,
      voiceState,
      testVoice,
      enableSound,
      lastAnnouncement,
      speaking,
      gestured,
    }),
    [
      notifications,
      unreadCount,
      markRead,
      markAllRead,
      dismiss,
      clearAll,
      resolveWaiterCall,
      resolvingCallIds,
      openWaiterCallIds,
      pendingVoiceCount,
      completedOrderIds,
      activeAnnouncementId,
      settings,
      setSettings,
      voiceAvailable,
      voiceName,
      hindiVoices,
      englishVoices,
      voiceState,
      testVoice,
      enableSound,
      lastAnnouncement,
      speaking,
      gestured,
    ],
  );

  return <AnnouncementContext.Provider value={value}>{children}</AnnouncementContext.Provider>;
}

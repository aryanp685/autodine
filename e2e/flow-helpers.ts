import { type Page } from '@playwright/test';

/**
 * WAIT FOR THE PAGE TO BE FULLY A REACT PAGE BEFORE CLICKING ANYTHING ON IT.
 *
 * The shell suite learned this the hard way (see waitForHydration in
 * shell.ts): Next.js serves real HTML first and attaches the behaviour
 * seconds later. A click that lands in between goes to a button that does
 * nothing yet -- it is not flaky, it is early.
 *
 * EVERY button and link, not the first one found: the shell hydrates first
 * and the screen it carries comes later, so a "somebody is hydrated" check
 * returns while the board's own buttons are still inert. Every button in
 * the DOM must carry React's mark before any of them is safe to press.
 *
 * Hidden inputs are excluded: Next.js drops its $ACTION_* bookkeeping
 * inputs into forms after hydration, and those never carry React's mark.
 * They are hidden, and nothing presses them.
 */
export async function waitForAppReady(page: Page): Promise<void> {
  await page.waitForFunction(
    () => {
      const interactive = document.querySelectorAll(
        'a, button, input:not([type="hidden"]), textarea, label',
      );
      if (interactive.length === 0) return false;
      for (const el of interactive) {
        let hydrated = false;
        for (const key of Object.keys(el)) {
          if (key.startsWith('__reactProps') || key.startsWith('__reactFiber')) {
            hydrated = true;
            break;
          }
        }
        if (!hydrated) return false;
      }
      return true;
    },
    undefined,
    { timeout: 20_000 },
  );
}

/**
 * Shared helpers for the browser-level restaurant-workflow tests.
 *
 * DEMO MODE (the default for `playwright.config.ts`)
 *
 * The app is started with no Supabase environment, which is a supported
 * state: every screen renders its own sample content, and any action that
 * would write to a database fails honestly ("Ordering is not available right
 * now.", "Nothing was recorded and no money changed hands."). These helpers
 * never fake success — they drive the real UI and assert what it really does.
 *
 * FIXTURES ARE THE PRODUCT'S OWN SAMPLE DATA
 *
 * The sample menu (lib/demo-data.ts), the sample kitchen board and the sample
 * counter queue are the fixtures. Nothing is seeded into a database because
 * there is no database: the disposable environment is the throwaway
 * `next start` on port 3100, and its localStorage is per-test.
 */

/** The demo cart key: cartKey('demo') = 'autodine.cart.' + 'demo'. */
export const DEMO_CART_KEY = 'autodine.cart.demo';

/** Seed the guest's localStorage cart before any page script runs. */
export async function seedCart(page: Page, lines: unknown[]): Promise<void> {
  await page.addInitScript(
    ([key, value]) => {
      // Seed once per tab. This script re-runs on every navigation, and a
      // refresh is exactly when the cart must SURVIVE, not be re-imposed:
      // without the marker, reloading would overwrite whatever the guest (or
      // the test) has changed since with the original seed.
      const marker = `seeded.${key}`;
      if (window.sessionStorage.getItem(marker)) return;
      window.sessionStorage.setItem(marker, '1');
      window.localStorage.setItem(key, value as string);
    },
    [DEMO_CART_KEY, JSON.stringify(lines)] as const,
  );
}

/**
 * Install a recording stub for the kitchen voice.
 *
 * WHY A STUB AND NOT THE REAL THING
 *
 * The dual engine tries the server TTS route first and falls back to the
 * browser Web Speech API. A headless Chromium has `speechSynthesis` but no
 * voices and no audio device, so a real run would decide "no Hindi voice" and
 * never announce anything — a green test proving nothing. This stub:
 *
 *   1. fails `/api/tts` on purpose, so the engine deterministically falls
 *      back to the browser path;
 *   2. replaces `speechSynthesis` with a recorder that reports one hi-IN
 *      voice (so `available()` is true) and fires `onstart`/`onend`;
 *   3. appends every utterance text to `window.__spoken`.
 *
 * Assertions are counts of announcement attempts — exactly the contract
 * "the same order is never announced twice". The words themselves are unit
 * tested in lib/announce.test.ts / lib/hindi.test.ts / lib/english.test.ts.
 */
export async function recordAnnouncements(
  page: Page,
  options: { playbackDurationMs?: number } = {},
): Promise<void> {
  const playbackDurationMs = options.playbackDurationMs ?? 5;
  await page.addInitScript((utteranceDurationMs) => {
    const spoken: string[] = [];
    const started: string[] = [];
    const startTimes: number[] = [];
    const startAnnouncementIds: Array<string | null> = [];
    const recorder = window as unknown as {
      __spoken: string[];
      __spokenStarts: string[];
      __spokenStartTimes: number[];
      __spokenStartAnnouncementIds: Array<string | null>;
      __spokenPlaybackDurationMs: number;
    };
    recorder.__spoken = spoken;
    recorder.__spokenStarts = started;
    recorder.__spokenStartTimes = startTimes;
    recorder.__spokenStartAnnouncementIds = startAnnouncementIds;
    recorder.__spokenPlaybackDurationMs = utteranceDurationMs;

    class FakeUtterance {
      text: string;
      voice: unknown = null;
      lang = '';
      rate = 1;
      pitch = 1;
      volume = 1;
      onstart: (() => void) | null = null;
      onend: (() => void) | null = null;
      onerror: ((event?: { error?: string }) => void) | null = null;
      constructor(text = '') {
        this.text = text;
      }
    }

    const timers = new Set<number>();
    const schedule = (callback: () => void, delayMs: number) => {
      let timer = 0;
      timer = window.setTimeout(() => {
        timers.delete(timer);
        callback();
      }, delayMs);
      timers.add(timer);
    };

    const synthesis = {
      speaking: false,
      pending: false,
      paused: false,
      onvoiceschanged: null,
      getVoices: () => [
        // The app ships one Hindi voice and refuses a male one, so the fixture
        // offers that female voice; Madhur stays in the list to prove the male
        // voice is skipped rather than chosen.
        { name: 'hi-IN-SwaraNeural', lang: 'hi-IN', localService: true, default: true },
        { name: 'Madhur (Hindi)', lang: 'hi-IN', localService: true, default: false },
        { name: 'Google US English', lang: 'en-US', localService: false, default: false },
      ],
      speak(utterance: { text?: string; onstart?: (() => void) | null; onend?: (() => void) | null }) {
        spoken.push(String(utterance?.text ?? ''));
        synthesis.pending = true;
        synthesis.speaking = false;
        // Let React commit the queue's active-toast state before Web Speech
        // emits onstart, then keep playback active for the configured duration.
        schedule(() => {
          if (!synthesis.pending) return;
          synthesis.pending = false;
          synthesis.speaking = true;
          if (utterance?.onstart) {
            started.push(String(utterance.text ?? ''));
            startTimes.push(Date.now());
            const activeProgress = document.querySelector('[data-announcement-progress="active"]');
            const activeToast = activeProgress?.closest('[data-announcement-toast]');
            startAnnouncementIds.push(activeToast?.getAttribute('data-announcement-toast') ?? null);
            utterance.onstart();
          }
          schedule(() => {
            if (!synthesis.speaking) return;
            synthesis.speaking = false;
            utterance?.onend?.();
          }, recorder.__spokenPlaybackDurationMs);
        }, 25);
      },
      cancel() {
        synthesis.speaking = false;
        synthesis.pending = false;
        for (const timer of timers) window.clearTimeout(timer);
        timers.clear();
      },
      pause() {},
      resume() {},
      addEventListener() {},
      removeEventListener() {},
    };

    // Install by DEFINING the properties. A plain assignment silently does
    // nothing: `window.speechSynthesis` is a read-only accessor in Chromium,
    // so `window.speechSynthesis = synthesis` throws in strict mode and is
    // dropped in sloppy mode -- the stub would exist here and be invisible to
    // the page, which is exactly the bug this guard keeps from coming back.
    Object.defineProperty(window, 'SpeechSynthesisUtterance', {
      value: FakeUtterance,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(window, 'speechSynthesis', {
      value: synthesis,
      configurable: true,
      writable: true,
    });
    if ((window as unknown as { speechSynthesis: unknown }).speechSynthesis !== (synthesis as unknown)) {
      throw new Error('speechSynthesis stub did not install');
    }
  }, playbackDurationMs);

  // Deterministic fallback: the server engine must fail so the stub is used.
  await page.route('**/api/tts', (route) =>
    route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: '{"error":"disabled under test"}',
    }),
  );
}

/** Spoken segments recorded on this page load. One order may have several. */
export async function announcementTexts(page: Page): Promise<string[]> {
  return page.evaluate(() => [...((window as unknown as { __spoken?: string[] }).__spoken ?? [])]);
}

/** How many announcement segments this page load has emitted. */
export async function announcementCount(page: Page): Promise<number> {
  return (await announcementTexts(page)).length;
}

export type AnnouncementSpeechStart = {
  text: string;
  startedAt: number;
  /** Active order toast at the synthetic Web Speech `onstart` callback. */
  announcementId: string | null;
};

/** Actual synthetic `onstart` events, with the Kitchen toast active at each start. */
export async function announcementStarts(page: Page): Promise<AnnouncementSpeechStart[]> {
  return page.evaluate(() => {
    const recorder = window as unknown as {
      __spokenStarts?: string[];
      __spokenStartTimes?: number[];
      __spokenStartAnnouncementIds?: Array<string | null>;
    };
    const texts = recorder.__spokenStarts ?? [];
    const times = recorder.__spokenStartTimes ?? [];
    const announcementIds = recorder.__spokenStartAnnouncementIds ?? [];
    return texts.map((text, index) => ({
      text,
      startedAt: times[index] ?? 0,
      announcementId: announcementIds[index] ?? null,
    }));
  });
}

/** Change how long synthetic playback stays active for subsequent utterances. */
export async function setAnnouncementPlaybackDuration(page: Page, durationMs: number): Promise<void> {
  if (!Number.isFinite(durationMs) || durationMs < 0) {
    throw new Error('Synthetic speech duration must be a non-negative number of milliseconds.');
  }
  await page.evaluate((nextDurationMs) => {
    const recorder = window as unknown as { __spokenPlaybackDurationMs?: number };
    if (typeof recorder.__spokenPlaybackDurationMs !== 'number') {
      throw new Error('Synthetic speech recorder is not installed on this page.');
    }
    recorder.__spokenPlaybackDurationMs = nextDurationMs;
  }, durationMs);
}

/** Parse "₹1,247" into 1247. */
export function rupees(text: string): number {
  const digits = text.replace(/[^0-9]/g, '');
  return digits ? Number(digits) : NaN;
}

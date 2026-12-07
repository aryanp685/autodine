import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The /api/tts relay.
 *
 * The thread through these tests: what the kitchen engine sends and what
 * the TTS client accepts must never drift apart again. The relay used to
 * pass the client's prosody strings straight through with decimal formats
 * ("+0.00%"), which the then-library rejected with `Invalid rate
 * '+0.00%'` — every request answered 503 and the kitchen silently fell
 * back to the device's (often female) Hindi voice. The route must coerce
 * prosody to the integer SSML format even when a stale client bundle
 * still sends decimals, escape SSML metacharacters in dish names, and
 * answer 503 (never hang) when the service misbehaves.
 */

const mocks = vi.hoisted(() => ({
  setMetadata: vi.fn(async (..._args: unknown[]): Promise<void> => {}),
  toStream: vi.fn(),
  close: vi.fn(),
  constructed: [] as unknown[],
  setMetadataCalls: [] as { voice: string; format: unknown }[],
  streamCalls: [] as { input: string; prosody: unknown }[],
}));

vi.mock('msedge-tts', () => ({
  MsEdgeTTS: class {
    constructor(options?: unknown) {
      mocks.constructed.push(options);
    }

    setMetadata(voice: string, format: unknown) {
      mocks.setMetadataCalls.push({ voice, format });
      return mocks.setMetadata(voice, format);
    }

    toStream(input: string, prosody: unknown) {
      mocks.streamCalls.push({ input, prosody });
      return mocks.toStream(input, prosody);
    }

    close() {
      return mocks.close();
    }
  },
  OUTPUT_FORMAT: {
    AUDIO_24KHZ_48KBITRATE_MONO_MP3: 'audio-24khz-48kbitrate-mono-mp3',
    AUDIO_24KHZ_96KBITRATE_MONO_MP3: 'audio-24khz-96kbitrate-mono-mp3',
  },
}));

vi.mock('@/lib/tts-access', () => ({ authorizeTts: vi.fn(async () => null) }));
import { POST } from './route';
import { authorizeTts } from '@/lib/tts-access';

function post(body: unknown): Request {
  return new Request('http://localhost/api/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

/** A stream that yields the given bytes and ends. */
function streamOf(...chunks: Buffer[]): { audioStream: AsyncGenerator<Buffer> } {
  return {
    audioStream: (async function* () {
      for (const chunk of chunks) yield chunk;
    })(),
  };
}

class ValueErrorStub extends Error {}

describe('POST /api/tts', () => {
  beforeEach(() => {
    vi.mocked(authorizeTts).mockResolvedValue(null);
    mocks.constructed.length = 0;
    mocks.setMetadataCalls.length = 0;
    mocks.streamCalls.length = 0;
    mocks.setMetadata.mockReset();
    mocks.setMetadata.mockResolvedValue(undefined);
    mocks.close.mockReset();
    mocks.toStream.mockReset();
    mocks.toStream.mockImplementation(() => streamOf(Buffer.from([1, 2, 3])));
    // The route logs failures on purpose — keep the test output clean.
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([null, [], 1, { text: 123 }, { text: {} }])('rejects unexpected JSON shapes without synthesis: %j', async body => {
    expect((await POST(post(body))).status).toBe(400);
    expect(mocks.constructed).toHaveLength(0);
  });
  it('rejects oversized request bodies and announcement text before synthesis', async () => {
    expect((await POST(post({ text: 'a'.repeat(9000) }))).status).toBe(413);
    expect((await POST(post({ text: 'a'.repeat(1001) }))).status).toBe(413);
    expect(mocks.constructed).toHaveLength(0);
  });

  it('does not contact the provider for unauthenticated callers', async()=>{
    vi.mocked(authorizeTts).mockResolvedValue(Response.json({error:'Sign in'},{status:401}));
    expect((await POST(post({text:'नमस्ते'}))).status).toBe(401);
    expect(mocks.constructed).toHaveLength(0);
  });

  it('returns audio/mpeg for a valid request', async () => {
    const response = await POST(post({ text: 'नमस्ते' }));

    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('audio/mpeg');
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
    expect(mocks.setMetadataCalls[0].voice).toBe('hi-IN-SwaraNeural');
    // Higher-fidelity audio: the natural-tone contract.
    expect(mocks.setMetadataCalls[0].format).toBe('audio-24khz-96kbitrate-mono-mp3');
    expect(mocks.streamCalls).toHaveLength(1);
  });

  it('passes integer SSML prosody through to the client', async () => {
    await POST(post({ text: 'नमस्ते' }));

    const { prosody } = mocks.streamCalls[0] as { prosody: Record<string, string> };
    // Defaults must be integers too — '+0.00%' was the production killer.
    expect(prosody.rate).toMatch(/^[+-]\d+%$/);
    expect(prosody.volume).toMatch(/^[+-]\d+%$/);
    expect(prosody.pitch).toMatch(/^[+-]\d+Hz$/);
  });

  it('coerces legacy decimal prosody from stale client bundles', async () => {
    await POST(post({ text: 'नमस्ते', rate: '+0.00%', pitch: '-20Hz' }));

    const { prosody } = mocks.streamCalls[0] as { prosody: Record<string, string> };
    expect(prosody.rate).toBe('+0%');
    expect(prosody.pitch).toBe('-20Hz');
    expect(prosody.volume).toBe('+0%');
  });

  it('coerces fractional prosody to integers', async () => {
    await POST(post({ text: 'नमस्ते', rate: '-8.00%', pitch: '-19.8Hz' }));

    const { prosody } = mocks.streamCalls[0] as { prosody: Record<string, string> };
    expect(prosody.rate).toBe('-8%');
    expect(prosody.pitch).toBe('-20Hz');
  });

  it('falls back to defaults for garbage prosody instead of failing', async () => {
    await POST(post({ text: 'नमस्ते', rate: 'ludicrous', pitch: 'deep' }));

    const { prosody } = mocks.streamCalls[0] as { prosody: Record<string, string> };
    expect(prosody.rate).toBe('+0%');
    expect(prosody.pitch).toBe('+0Hz'); // the female voice's natural pitch
  });

  it('falls back to the female voice for an unknown voice name', async () => {
    await POST(post({ text: 'नमस्ते', voice: 'hi-IN-NonExistentNeural' }));

    expect(mocks.setMetadataCalls[0].voice).toBe('hi-IN-SwaraNeural');
  });

  it('accepts a voice from the catalogue', async () => {
    await POST(post({ text: 'नमस्ते', voice: 'hi-IN-SwaraNeural' }));

    expect(mocks.setMetadataCalls[0].voice).toBe('hi-IN-SwaraNeural');
  });

  it('refuses a stale male voice name and speaks in the female voice', async () => {
    await POST(post({ text: 'नमस्ते', voice: 'hi-IN-MadhurNeural' }));

    expect(mocks.setMetadataCalls[0].voice).toBe('hi-IN-SwaraNeural');
    expect(mocks.streamCalls[0].prosody).toMatchObject({ pitch: '+0Hz' });
  });

  it('uses the female voice pitch for both explicit and default requests', async () => {
    // Female-only: the default and the explicit Swara request share one pitch.
    await POST(post({ text: 'नमस्ते', voice: 'hi-IN-SwaraNeural' }));
    let { prosody } = mocks.streamCalls.at(-1) as { prosody: Record<string, string> };
    expect(prosody.pitch).toBe('+0Hz');

    await POST(post({ text: 'नमस्ते' }));
    ({ prosody } = mocks.streamCalls.at(-1) as { prosody: Record<string, string> });
    expect(prosody.pitch).toBe('+0Hz');
  });

  it('passes sentence terminators through as punctuation', async () => {
    // The Read Aloud endpoint rejects SSML nesting (verified live in CI),
    // so the danda is what pauses between sentences — it must reach the
    // service as text, never stripped or escaped into noise.
    await POST(post({ text: 'नया ऑर्डर, टेबल टी वन। दो बटर नान।' }));

    const { input } = mocks.streamCalls.at(-1) as { input: string };
    expect(input).toBe('नया ऑर्डर, टेबल टी वन। दो बटर नान।');
  });

  it('escapes SSML metacharacters in announcement text', async () => {
    // Dish names like "Fish & Chips" or "Dal <special>" are malformed SSML
    // if passed through raw — the synthesis request would be rejected.
    await POST(post({ text: 'Fish & Chips <hot>' }));

    expect(mocks.streamCalls[0].input).toBe('Fish &amp; Chips &lt;hot&gt;');
  });

  it('rejects a missing text with 400', async () => {
    const response = await POST(post({}));
    expect(response.status).toBe(400);
    expect(mocks.streamCalls).toHaveLength(0);
  });

  it('rejects invalid JSON with 400', async () => {
    const response = await POST(post('not json'));
    expect(response.status).toBe(400);
  });

  it('answers 503 when the client fails to connect', async () => {
    mocks.setMetadata.mockRejectedValue(new ValueErrorStub('Edge TTS WebSocket error'));

    const response = await POST(post({ text: 'नमस्ते' }));

    expect(response.status).toBe(503);
    const body = await response.json() as { error: string };
    expect(body.error).toBe('TTS service unavailable');
  });

  it('answers 503 when synthesis hangs past the deadline', async () => {
    vi.useFakeTimers();
    try {
      // A stream that never yields — the audio loop would wait forever.
      mocks.toStream.mockReturnValue({
        audioStream: (async function* () {
          await new Promise(() => { /* never settles */ });
        })(),
      });

      const pending = POST(post({ text: 'नमस्ते' }));
      await vi.advanceTimersByTimeAsync(20_000);
      const response = await pending;

      expect(response.status).toBe(503);
    } finally {
      vi.useRealTimers();
    }
  });

  it('closes the client connection after success and failure', async () => {
    await POST(post({ text: 'नमस्ते' }));
    expect(mocks.close).toHaveBeenCalledTimes(1);

    mocks.setMetadata.mockRejectedValue(new ValueErrorStub('gone'));
    await POST(post({ text: 'नमस्ते' }));
    expect(mocks.close).toHaveBeenCalledTimes(2);
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';

const { GET } = await import('./route');

function body() {
  return GET().json() as Promise<Record<string, unknown>>;
}

describe('analytics health check', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('reports a configured deployment', async () => {
    vi.stubEnv('NEXT_PUBLIC_GA4_MEASUREMENT_ID', 'G-FEFHYC684E');
    const json = await body();
    expect(json.googleAnalytics).toBe('configured');
    expect(json.measurementIdPrefix).toBe('G-FE');
    expect(json.measurementIdLength).toBe(12);
  });

  it('reports a missing one with the reason, not a silent false', async () => {
    vi.stubEnv('NEXT_PUBLIC_GA4_MEASUREMENT_ID', '');
    const json = await body();
    expect(json.googleAnalytics).toBe('missing');
    expect(json.measurementIdPrefix).toBeNull();
    expect(String(json.hint)).toContain('redeploy');
  });

  it('treats a blank or whitespace value as missing', async () => {
    vi.stubEnv('NEXT_PUBLIC_GA4_MEASUREMENT_ID', '   ');
    expect((await body()).googleAnalytics).toBe('missing');
  });

  /** The endpoint is public: it must never grow into a config dump. */
  it('never echoes a secret-looking variable or the full ID', async () => {
    vi.stubEnv('NEXT_PUBLIC_GA4_MEASUREMENT_ID', 'G-FEFHYC684E');
    vi.stubEnv('SUPABASE_SECRET_KEY', 'sb_secret_do_not_leak');
    vi.stubEnv('ADMIN_SECRET', 'also-do-not-leak');
    const raw = JSON.stringify(await body());
    expect(raw).not.toContain('sb_secret_do_not_leak');
    expect(raw).not.toContain('also-do-not-leak');
    expect(raw).not.toContain('G-FEFHYC684E');
  });
});

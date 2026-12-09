import { describe, expect, it } from 'vitest';

import { buildCsp } from './csp';

describe('buildCsp', () => {
  const csp = buildCsp({ nonce: 'test-nonce', supabaseUrl: 'https://abc.supabase.co' });

  it('carries the per-request nonce and never opens script-src wide', () => {
    expect(csp).toContain("script-src 'self' 'nonce-test-nonce'");
    expect(csp).not.toMatch(/script-src[^;]*unsafe-inline/);
    expect(csp).not.toContain('unsafe-eval');
  });

  it('opens eval only for a development server, never for a built one', () => {
    expect(csp).not.toContain('unsafe-eval');
    const dev = buildCsp({ nonce: 'n', dev: true });
    expect(dev).toContain("script-src 'self' 'nonce-n' 'unsafe-eval'");
    expect(dev).not.toMatch(/script-src[^;]*unsafe-inline/);
  });

  it('closes the classic holes', () => {
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("frame-ancestors 'self'");
    expect(csp).toContain("form-action 'self'");
    expect(csp).toContain("default-src 'self'");
  });

  it('allows kitchen TTS blob audio only through the media directive', () => {
    expect(csp).toContain("media-src 'self' blob:");
    expect(csp).not.toMatch(/default-src[^;]*blob:/);
    expect(csp).not.toMatch(/script-src[^;]*blob:/);
  });

  it('allows Supabase and realtime but no unapproved payment provider or iframe', () => {
    expect(csp).toContain('https://abc.supabase.co');
    expect(csp).toContain('wss://abc.supabase.co');
    expect(csp).toContain("frame-src 'none'");
    expect(csp).not.toContain('razorpay');
  });

  it('leaves the supabase origin out in demo mode, and ignores junk values', () => {
    const demo = buildCsp({ nonce: 'n' });
    expect(demo).not.toContain('supabase');
    expect(demo).toContain("default-src 'self'");

    const junk = buildCsp({ nonce: 'n', supabaseUrl: 'http://not-https.example' });
    expect(junk).not.toContain('not-https.example');
    expect(buildCsp({ nonce: 'n', supabaseUrl: 'not a url' })).not.toContain('not a url');
  });

  it('allows loopback print bridge connections without opening arbitrary remote HTTP', () => {
    expect(csp).toContain('http://127.0.0.1:*');
    expect(csp).toContain('http://localhost:*');
    expect(csp).not.toMatch(/connect-src[^;]*\bhttp:\/\/\*/);
    expect(csp).not.toMatch(/connect-src[^;]*\s\*/);
  });

  it('keeps styles practical but scripts strict (style attrs cannot carry a nonce)', () => {
    expect(csp).toContain("style-src 'self' 'unsafe-inline'");
    expect(csp).toContain("font-src 'self'");
  });

  /**
   * The bug this guards against, twice over.
   *
   * First the policy allowed no Google host at all, so the browser refused
   * gtag.js and every beacon without a visible error. Then the fix made the
   * allowance conditional on the measurement ID being visible to the process
   * building the header -- a different fact from whether the client bundle
   * ships the tag, so the header could omit the host while the page loaded it
   * anyway. The policy is not conditional any more, and this asserts that.
   */
  it('always allows the Google tag, whatever the environment', () => {
    for (const gaMeasurementId of [undefined, '', 'G-FEFHYC684E', '   ']) {
      const policy = buildCsp({ nonce: 'n', gaMeasurementId });
      expect(policy, `omitted the tag host for ${JSON.stringify(gaMeasurementId)}`).toMatch(
        /script-src[^;]*https:\/\/www\.googletagmanager\.com/,
      );
      expect(policy).toMatch(/connect-src[^;]*google-analytics\.com/);
      expect(policy).toMatch(/connect-src[^;]*analytics\.google\.com/);
      // The beacon can arrive as an image too (no-JS fallback).
      expect(policy).toMatch(/img-src[^;]*google-analytics\.com/);
    }
  });

  it('keeps the Google allowance from widening anything else', () => {
    const withGa = buildCsp({ nonce: 'n', gaMeasurementId: 'G-TEST' });
    // Still no inline scripts, still no arbitrary remote script host.
    expect(withGa).not.toMatch(/script-src[^;]*unsafe-inline/);
    expect(withGa).toMatch(/script-src 'self' 'nonce-n' https:\/\/www\.googletagmanager\.com/);
    expect(withGa).not.toMatch(/connect-src[^;]*\s\*\s*;/);
    expect(withGa).toContain("object-src 'none'");
  });
});

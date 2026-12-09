import { describe, expect, it } from 'vitest';

import { GET } from './route';
import { buildCsp } from '@/lib/csp';

/**
 * The endpoint exists because two fixes in a row claimed to allow the Google
 * tag while the browser kept refusing it. So the assertion that matters is not
 * "it reports allowed" -- it is "what it reports matches the header the proxy
 * builds".
 */
describe('CSP health check', () => {
  it('reports the tag as permitted', async () => {
    const json = (await GET().json()) as {
      tagPermitted: boolean;
      detail: Record<string, string>;
    };
    expect(json.tagPermitted).toBe(true);
    expect(json.detail.gtagScript).toBe('allowed');
    expect(json.detail.collectBeacon).toBe('allowed');
  });

  it('cannot disagree with the policy the proxy actually builds', async () => {
    const json = (await GET().json()) as { scriptSrc: string };
    const proxyPolicy = buildCsp({ nonce: 'healthcheck-nonce' });
    const proxyScriptSrc = proxyPolicy
      .split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith('script-src '));

    expect(json.scriptSrc).toBe(proxyScriptSrc);
    // And that shared policy really does name the tag host.
    expect(json.scriptSrc).toContain('https://www.googletagmanager.com');
  });

  it('never emits a wildcard script source', async () => {
    const json = (await GET().json()) as { scriptSrc: string };
    expect(json.scriptSrc).not.toMatch(/script-src[^;]*\s\*\s*($|;)/);
    expect(json.scriptSrc).not.toContain('unsafe-inline');
  });
});

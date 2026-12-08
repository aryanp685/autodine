import { beforeEach, describe, expect, it } from 'vitest';

/**
 * An owner signed in on one address and opened AutoDine on the other, then was
 * asked to log in again. The session cookie carries no Domain attribute, so
 * `www.autodine.in` and `autodine.in` are two separate sign-ins unless one
 * address sends the browser to the other. This pins that redirect, and pins
 * that every other host — preview URLs, localhost, the bare IP — keeps working.
 */

const nextConfig = (await import('../next.config.mjs')).default;

type Rule = {
  source: string;
  has?: { type: string; value: string }[];
  destination?: string;
  permanent?: boolean;
};

async function rules(): Promise<Rule[]> {
  const configured = await nextConfig.redirects?.();
  return (configured ?? []) as Rule[];
}

function hostOf(rule: Rule): string | undefined {
  return rule.has?.find((condition) => condition.type === 'host')?.value;
}

beforeEach(() => {
  expect(nextConfig.redirects).toBeTypeOf('function');
});

describe('canonical host', () => {
  it('sends www.autodine.in to autodine.in with the path intact', async () => {
    const rule = (await rules()).find((candidate) => hostOf(candidate) === 'www.autodine.in');

    expect(rule).toBeDefined();
    expect(rule?.source).toBe('/:path*');
    expect(rule?.destination).toBe('https://autodine.in/:path*');
    expect(rule?.permanent).toBe(true);
  });

  it('leaves every other host alone', async () => {
    const hosts = (await rules()).map(hostOf).filter(Boolean);

    expect(hosts).toEqual(['www.autodine.in']);
  });
});

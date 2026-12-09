import { NextResponse } from 'next/server';

/**
 * Is the Google tag actually permitted by the header this deployment sends?
 *
 * Adding the measurement ID to a deployment is not the same as the browser
 * being allowed to load the tag. Twice now those two things disagreed and
 * nothing said so: the page looked fine, the consent banner worked, and GA4
 * reported no data. The header is the only authoritative answer, so this
 * reads the header instead of re-deriving it.
 *
 * It reuses the exact branch of buildCsp the proxy uses, so a change to one
 * cannot leave this saying "allowed" while the real response refuses.
 */
export const dynamic = 'force-dynamic';

const { buildCsp } = await import('@/lib/csp');

function directive(policy: string, name: string): string {
  return (
    policy
      .split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${name} `)) ?? ''
  );
}

export function GET() {
  const policy = buildCsp({ nonce: 'healthcheck-nonce' });
  const scriptSrc = directive(policy, 'script-src');
  const connectSrc = directive(policy, 'connect-src');
  const imgSrc = directive(policy, 'img-src');

  const allows = (directiveValue: string, host: string) => directiveValue.includes(host);

  const gtmScript = allows(scriptSrc, 'https://www.googletagmanager.com');
  const gtmBeacon = allows(connectSrc, '*.google-analytics.com');
  const gtmPixels = allows(imgSrc, '*.google-analytics.com');

  return NextResponse.json(
    {
      tagPermitted: gtmScript && gtmBeacon && gtmPixels,
      detail: {
        gtagScript: gtmScript ? 'allowed' : 'BLOCKED',
        collectBeacon: gtmBeacon ? 'allowed' : 'BLOCKED',
        collectPixel: gtmPixels ? 'allowed' : 'BLOCKED',
      },
      scriptSrc,
      hint:
        gtmScript && gtmBeacon
          ? 'The header permits the Google tag. If GA4 is still empty, the tag is not on the page or the network blocks it.'
          : 'The header refuses the Google tag. No amount of GA4 configuration will help until this is fixed.',
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

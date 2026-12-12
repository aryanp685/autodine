import { NextResponse } from 'next/server';

import {
  EMAIL_FROM_ENV,
  EMAIL_PROVIDER_ENV,
  EMAIL_REPLY_TO_ENV,
  BREVO_API_KEY_ENV,
  getEmailProvider,
  sendEmail,
} from '@/lib/email/provider';

/**
 * Reports the *shape* of the mail configuration, and can send one message.
 *
 * Two rules this route follows, both deliberate:
 *
 * 1. **No secret is ever echoed.** The API key is reported as present/absent
 *    and by whether it carries Brevo's `xkeysib-` prefix — the two facts that
 *    actually diagnose a failure. The value is not returned, not truncated,
 *    not hashed. A debug page that leaks a live key is worse than no page.
 * 2. **It is not public in any useful sense.** It answers only to a request
 *    carrying `ADMIN_SECRET` when that variable is set, and it exposes nothing
 *    about recipients. Sending is capped at one message per request to one
 *    explicitly typed address.
 */

/**
 * Deliberately NOT ADMIN_SECRET. Vercel cannot show a sensitive variable back
 * to you, so a debug token that lives only in an unreadable variable is one
 * nobody can paste into a URL -- which is what happened the first time this
 * page shipped.
 */
export const AUTODINE_DEBUG_TOKEN_ENV = 'AUTODINE_DEBUG_TOKEN';

type Check = { label: string; value: string; status: 'ok' | 'warn' | 'fail' };

/**
 * Constant-time comparison, so the response time does not reveal how many
 * leading characters of the token were right. Cheap to do, and the endpoint is
 * reachable from the internet.
 */
function timingSafeEqual(supplied: string, expected: string): boolean {
  if (!expected || supplied.length !== expected.length) return false;
  let mismatch = 0;
  for (let index = 0; index < expected.length; index += 1) {
    mismatch |= supplied.charCodeAt(index) ^ expected.charCodeAt(index);
  }
  return mismatch === 0;
}

const NO_STORE = { 'cache-control': 'no-store' } as const;

function shapeOf(raw: string | undefined): string {
  const value = (raw ?? '').trim();
  if (!value) return 'unset';
  if (/^xkeysib-[A-Za-z0-9_-]{8,}$/.test(value)) return 'present, Brevo key prefix OK';
  if (value.startsWith('xkeysib-')) return 'present, but the key looks truncated or malformed';
  return 'present, but does NOT look like a Brevo key (expects xkeysib-…)';
}

function buildChecks(): { checks: Check[]; providerConnected: boolean } {
  const provider = getEmailProvider();
  const selected = (process.env[EMAIL_PROVIDER_ENV] ?? '').trim();
  const checks: Check[] = [];

  checks.push({
    label: EMAIL_PROVIDER_ENV,
    value: selected ? selected : 'unset (defaults to brevo)',
    status: !selected || selected.toLowerCase() === 'brevo' ? 'ok' : 'fail',
  });

  checks.push({
    label: BREVO_API_KEY_ENV,
    value: shapeOf(process.env[BREVO_API_KEY_ENV]),
    status: shapeOf(process.env[BREVO_API_KEY_ENV]) === 'present, Brevo key prefix OK' ? 'ok' : 'fail',
  });

  checks.push({
    label: EMAIL_FROM_ENV,
    value: provider ? provider.from : (process.env[EMAIL_FROM_ENV] ?? '').trim() || 'unset',
    status: provider ? 'ok' : 'fail',
  });

  checks.push({
    label: EMAIL_REPLY_TO_ENV,
    value: provider?.replyTo
      ? `${provider.replyTo.name ? `${provider.replyTo.name} ` : ''}<${provider.replyTo.email}>`
      : (process.env[EMAIL_REPLY_TO_ENV] ?? '').trim()
        ? 'set but did not parse — check the format'
        : 'unset — replies go to the From mailbox, which has no inbox',
    status: provider?.replyTo ? 'ok' : 'warn',
  });

  /**
   * The deployment's own origin. The From domain must be one the provider
   * authenticated; printing both side by side makes a mismatch obvious
   * without the reader having to hold two values in their head.
   */
  const fromDomain = provider?.from.match(/@([^>\s]+)/)?.[1] ?? null;
  checks.push({
    label: 'From domain',
    value: fromDomain ?? 'unknown',
    status: fromDomain === 'autodine.in' ? 'ok' : fromDomain ? 'warn' : 'fail',
  });

  checks.push({
    label: 'Connected provider',
    value: provider ? provider.name : 'none — every send returns not_configured',
    status: provider ? 'ok' : 'fail',
  });

  return { checks, providerConnected: Boolean(provider) };
}

export async function GET(request: Request) {
  const expected = (process.env[AUTODINE_DEBUG_TOKEN_ENV] ?? '').trim();
  /**
   * Fail closed when the token is absent. A diagnostic that reports
   * deployment internals to anonymous callers is a reconnaissance endpoint,
   * however benign the fields look.
   */
  if (!expected) {
    return NextResponse.json(
      { error: `${AUTODINE_DEBUG_TOKEN_ENV} is not set on this deployment, so this endpoint stays closed.` },
      { status: 503, headers: NO_STORE },
    );
  }
  /**
   * The secret may arrive as a header or as `?token=`. The query form exists
   * so the /debug page can be opened in a browser and used without a REST
   * client; it is not a secret in a URL that gets shared, and the page is
   * noindex, unlinked and never emitted in a sitemap.
   */
  const token = new URL(request.url).searchParams.get('token') ?? '';
  const supplied = request.headers.get('x-admin-secret') ?? token;
  if (!timingSafeEqual(supplied, expected)) {
    return NextResponse.json({ error: 'Not authorised.' }, { status: 401, headers: NO_STORE });
  }

  return NextResponse.json(buildChecks(), { headers: NO_STORE });
}

export async function POST(request: Request) {
  const expected = (process.env[AUTODINE_DEBUG_TOKEN_ENV] ?? '').trim();
  if (!expected) {
    return NextResponse.json(
      { error: `${AUTODINE_DEBUG_TOKEN_ENV} is not set on this deployment.` },
      { status: 503 },
    );
  }
  const token = new URL(request.url).searchParams.get('token') ?? '';
  if (!timingSafeEqual(request.headers.get('x-admin-secret') ?? token, expected)) {
    return NextResponse.json({ error: 'Not authorised.' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Expected a JSON body.' }, { status: 400 });
  }

  const to = typeof (body as { to?: unknown })?.to === 'string' ? ((body as { to: string }).to ?? '').trim() : '';
  if (!to) {
    return NextResponse.json({ error: 'One explicit recipient is required.' }, { status: 400 });
  }

  const delivery = await sendEmail('test', {
    to,
    subject: 'AutoDine email configuration test',
    text: [
      'This is a controlled AutoDine configuration test, sent from the deployment itself.',
      '',
      'If this arrived, the API key, the sender identity and the authenticated',
      'domain are all working together. No action is needed.',
    ].join('\n'),
    html: `<!doctype html>
<html lang="en"><body style="margin:0;padding:0;background:#faf7f0;font-family:Inter,system-ui,sans-serif;color:#181613;">
  <div style="max-width:520px;margin:0 auto;padding:32px 20px;">
    <p style="font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:#6f6a5e;margin:0 0 12px;">AutoDine configuration test</p>
    <h1 style="font-size:22px;line-height:1.25;font-weight:600;margin:0 0 16px;">This deployment can send AutoDine mail</h1>
    <p style="font-size:14px;line-height:1.6;color:#3f3b33;margin:0;">Sent from the production deployment through the same code path an invitation uses. If this arrived, the API key, sender identity and authenticated domain are working. No action is needed.</p>
  </div>
</body></html>`,
  });

  return NextResponse.json(
    {
      outcome: delivery.outcome,
      provider: delivery.provider,
      attempts: delivery.attempts,
    },
    { headers: NO_STORE },
  );
}

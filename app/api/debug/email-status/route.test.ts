import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ENV_BACKUP = { ...process.env };

function restoreEnv() {
  for (const key of Object.keys(process.env)) {
    if (!(key in ENV_BACKUP)) delete process.env[key];
  }
  Object.assign(process.env, ENV_BACKUP);
}

async function loadRoute() {
  vi.resetModules();
  return import('./route');
}

function request(path: string, init?: RequestInit) {
  return new Request(`https://autodine.in${path}`, init);
}

describe('GET /api/debug/email-status', () => {
  beforeEach(() => {
    restoreEnv();
    delete process.env.AUTODINE_DEBUG_TOKEN;
    delete process.env.BREVO_API_KEY;
    delete process.env.AUTODINE_EMAIL_FROM;
    delete process.env.AUTODINE_EMAIL_PROVIDER;
    delete process.env.AUTODINE_EMAIL_REPLY_TO;
  });
  afterEach(restoreEnv);

  it('stays closed when the debug token is not set on the deployment', async () => {
    const { GET } = await loadRoute();
    const response = await GET(request('/api/debug/email-status'));
    expect(response.status).toBe(503);
  });

  it('rejects a wrong token without reading any configuration', async () => {
    process.env.AUTODINE_DEBUG_TOKEN = 'correct-secret';
    const { GET } = await loadRoute();
    const response = await GET(request('/api/debug/email-status?token=wrong'));
    expect(response.status).toBe(401);
  });

  it('never returns the API key, even when the configuration is correct', async () => {
    process.env.AUTODINE_DEBUG_TOKEN = 'correct-secret';
    process.env.AUTODINE_EMAIL_PROVIDER = 'brevo';
    process.env.BREVO_API_KEY = 'xkeysib-abcdefghijklmnopqrstuvwxyz0123456789';
    process.env.AUTODINE_EMAIL_FROM = 'AutoDine <invites@autodine.in>';
    process.env.AUTODINE_EMAIL_REPLY_TO = 'AutoDine <contact@autodine.in>';

    const { GET } = await loadRoute();
    const response = await GET(request('/api/debug/email-status?token=correct-secret'));
    const body = await response.text();

    expect(response.status).toBe(200);
    // The value must not appear anywhere in the payload -- not whole, not
    // truncated, not base64. A debug page that leaks a live key is worse than
    // no debug page.
    expect(body).not.toContain('xkeysib-abcdefghijklmnopqrstuvwxyz');
    expect(body).not.toContain('abcdefghijklm');
    expect(body).toContain('Brevo key prefix OK');

    const parsed = JSON.parse(body) as { providerConnected: boolean; checks: { label: string }[] };
    expect(parsed.providerConnected).toBe(true);
    expect(parsed.checks.map((c) => c.label)).toContain('AUTODINE_EMAIL_REPLY_TO');
  });

  it('reports the absence of a provider instead of inventing one', async () => {
    process.env.AUTODINE_DEBUG_TOKEN = 'correct-secret';
    const { GET } = await loadRoute();
    const response = await GET(request('/api/debug/email-status?token=correct-secret'));
    const parsed = (await response.json()) as { providerConnected: boolean };

    expect(parsed.providerConnected).toBe(false);
  });

  it('flags a malformed From identity rather than reporting it as connected', async () => {
    process.env.AUTODINE_DEBUG_TOKEN = 'correct-secret';
    process.env.BREVO_API_KEY = 'xkeysib-abcdefghijklmnopqrstuvwxyz0123456789';
    process.env.AUTODINE_EMAIL_FROM = 'not-an-address';

    const { GET } = await loadRoute();
    const response = await GET(request('/api/debug/email-status?token=correct-secret'));
    const parsed = (await response.json()) as { providerConnected: boolean };

    expect(parsed.providerConnected).toBe(false);
  });

  it('marks a non-Brevo key shape as a failure, because the provider fails closed', async () => {
    process.env.AUTODINE_DEBUG_TOKEN = 'correct-secret';
    process.env.BREVO_API_KEY = 'sk-some-other-provider-key';
    process.env.AUTODINE_EMAIL_FROM = 'AutoDine <invites@autodine.in>';

    const { GET } = await loadRoute();
    const response = await GET(request('/api/debug/email-status?token=correct-secret'));
    const body = await response.text();

    expect(body).toContain('does NOT look like a Brevo key');
    expect(body).not.toContain('sk-some-other-provider-key');
  });
});

describe('POST /api/debug/email-status', () => {
  beforeEach(() => {
    restoreEnv();
    delete process.env.AUTODINE_DEBUG_TOKEN;
    delete process.env.BREVO_API_KEY;
    delete process.env.AUTODINE_EMAIL_FROM;
  });
  afterEach(restoreEnv);

  it('sends nothing without authorisation', async () => {
    process.env.AUTODINE_DEBUG_TOKEN = 'correct-secret';
    const { POST } = await loadRoute();
    const response = await POST(
      request('/api/debug/email-status', {
        method: 'POST',
        body: JSON.stringify({ to: 'someone@example.com' }),
      }),
    );
    expect(response.status).toBe(401);
  });

  it('requires one explicitly typed recipient', async () => {
    process.env.AUTODINE_DEBUG_TOKEN = 'correct-secret';
    const { POST } = await loadRoute();
    const response = await POST(
      request('/api/debug/email-status?token=correct-secret', {
        method: 'POST',
        body: JSON.stringify({}),
      }),
    );
    expect(response.status).toBe(400);
  });

  it('reports not_configured instead of claiming a delivery', async () => {
    process.env.AUTODINE_DEBUG_TOKEN = 'correct-secret';
    const { POST } = await loadRoute();
    const response = await POST(
      request('/api/debug/email-status?token=correct-secret', {
        method: 'POST',
        body: JSON.stringify({ to: 'someone@example.com' }),
      }),
    );
    const parsed = (await response.json()) as { outcome: string };
    expect(parsed.outcome).toBe('not_configured');
  });
});

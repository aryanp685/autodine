'use client';

import { useState } from 'react';

type Check = {
  label: string;
  value: string;
  status: 'ok' | 'warn' | 'fail';
};

type Report = {
  checks: Check[];
  providerConnected: boolean;
};

type ErrorBody = { error?: string };

type SendResult = {
  outcome: string;
  provider: string;
  attempts: number;
  detail?: string;
};

const TONE: Record<Check['status'], string> = {
  ok: 'text-emerald-700',
  warn: 'text-amber-700',
  fail: 'text-red-700',
};

const MARK: Record<Check['status'], string> = { ok: '✓', warn: '!', fail: '✗' };

/**
 * The operator opens /debug/email?token=<AUTODINE_DEBUG_TOKEN>. The token stays
 * in the address bar and in this component's memory; it is never rendered,
 * logged, or written to storage.
 *
 * It is a separate variable from ADMIN_SECRET on purpose: Vercel will not show
 * a sensitive variable back to its owner, so a token that lives only there can
 * never be pasted into a URL. A token that cannot be copied is a page nobody
 * can use -- which is exactly how the first version of this page failed.
 */
function readToken(): string {
  if (typeof window === 'undefined') return '';
  return new URLSearchParams(window.location.search).get('token') ?? '';
}

export function EmailDiagnostics() {
  const [token] = useState(readToken);
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(false);
  const [recipient, setRecipient] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<SendResult | null>(null);

  async function check() {
    setLoading(true);
    try {
      const response = await fetch(`/api/debug/email-status?token=${encodeURIComponent(readToken())}`, {
        cache: 'no-store',
      });
      const body = (await response.json()) as Report | ErrorBody;
      if ('error' in body && body.error) {
        // Say what the server said. A silent empty table sends the reader
        // hunting in the wrong place.
        setReport({ checks: [{ label: 'Server', value: body.error, status: 'fail' }], providerConnected: false });
        return;
      }
      setReport(body as Report);
    } catch {
      setReport({ checks: [{ label: 'Endpoint', value: 'could not be reached', status: 'fail' }], providerConnected: false });
    } finally {
      setLoading(false);
    }
  }

  async function sendTest() {
    setSending(true);
    setSent(null);
    try {
      const response = await fetch(`/api/debug/email-status?token=${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ to: recipient.trim() }),
      });
      const body = (await response.json()) as SendResult | ErrorBody;
      if ('error' in body && body.error) {
        setSent({ outcome: 'failed', provider: 'none', attempts: 0, detail: body.error });
        return;
      }
      setSent(body as SendResult);
    } catch {
      setSent({ outcome: 'failed', provider: 'none', attempts: 0, detail: 'Request could not be sent.' });
    } finally {
      setSending(false);
    }
  }

  return (
    <main className="mx-auto max-w-[860px] px-4 py-14 sm:px-6 lg:px-8">
      <p className="text-[11px] uppercase tracking-[0.16em] text-[#6f6a5e]">Diagnostics</p>
      <h1 className="mt-2 text-[clamp(1.8rem,4vw,2.6rem)] leading-[1.1] text-[#102E24]">
        Can this deployment send mail?
      </h1>
      <p className="mt-3 max-w-[62ch] text-[14px] leading-relaxed text-[#3f3b33]">
        Reads the variables this deployment was built with and reports their <strong>shape</strong> — never a
        value. Clicking below sends one real message through the same code path an invitation uses.
      </p>

      {!token ? (
        <div className="mt-5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-[13px] leading-relaxed text-amber-900">
          <p className="font-semibold">This page needs a token in the URL.</p>
          <p className="mt-1">
            Add a variable named <code className="font-mono text-[12px]">AUTODINE_DEBUG_TOKEN</code> in Vercel
            (Production), with any long random value you can read back — it is deliberately{' '}
            <strong>not</strong> a sensitive variable, because Vercel will not show a sensitive one to you again.
            Then open:
          </p>
          <p className="mt-2 break-all font-mono text-[12px]">
            /debug/email?token=YOUR_VALUE_HERE
          </p>
        </div>
      ) : null}

      <button
        type="button"
        onClick={check}
        disabled={loading}
        className="mt-6 inline-flex h-11 items-center justify-center rounded-full bg-[#B4530F] px-6 text-[14px] font-semibold text-white transition-colors hover:bg-[#9C4409] disabled:opacity-60"
      >
        {loading ? 'Checking…' : 'Check configuration'}
      </button>

      {report ? (
        <section className="mt-8">
          <div
            className={`rounded-xl border px-4 py-3 text-[13.5px] font-medium ${
              report.providerConnected
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-red-200 bg-red-50 text-red-800'
            }`}
          >
            {report.providerConnected
              ? 'A provider is connected. Configuration is complete — sending is the remaining question.'
              : 'No provider is connected. Every send from this deployment returns "not_configured".'}
          </div>

          <dl className="mt-4 divide-y divide-[#e8e1d5] rounded-xl border border-[#e8e1d5] bg-white">
            {report.checks.map((item) => (
              <div key={item.label} className="flex items-start gap-3 px-4 py-3">
                <span className={`mt-0.5 w-4 shrink-0 text-[15px] font-semibold ${TONE[item.status]}`}>
                  {MARK[item.status]}
                </span>
                <dt className="w-[190px] shrink-0 text-[13px] text-[#6f6a5e]">{item.label}</dt>
                <dd className="min-w-0 break-words text-[13px] text-[#181613]">{item.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      {report?.providerConnected ? (
        <section className="mt-10 rounded-xl border border-[#e8e1d5] bg-[#faf7f0] p-5">
          <h2 className="text-[16px] font-semibold text-[#102E24]">Send one real message</h2>
          <p className="mt-1 text-[13px] leading-relaxed text-[#3f3b33]">
            Arrives from <code className="text-[12px]">invites@autodine.in</code>; replies go to{' '}
            <code className="text-[12px]">contact@autodine.in</code>. One recipient, typed each time — this
            cannot become a bulk sender.
          </p>

          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <input
              type="email"
              value={recipient}
              onChange={(event) => setRecipient(event.target.value)}
              placeholder="you@example.com"
              className="h-11 min-w-0 flex-1 rounded-lg border border-[#d9cfbe] bg-white px-3 text-[14px] text-[#181613] outline-none focus:border-[#B4530F]"
            />
            <button
              type="button"
              onClick={sendTest}
              disabled={sending || !recipient.includes('@')}
              className="inline-flex h-11 items-center justify-center rounded-full bg-[#102E24] px-6 text-[14px] font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {sending ? 'Sending…' : 'Send test'}
            </button>
          </div>

          {sent ? (
            <div
              className={`mt-4 rounded-lg border px-4 py-3 text-[13px] ${
                sent.outcome === 'delivered'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-red-200 bg-red-50 text-red-900'
              }`}
            >
              <p className="font-semibold">
                {sent.outcome === 'delivered'
                  ? 'Brevo accepted the message.'
                  : sent.outcome === 'not_configured'
                    ? 'No provider connected in this deployment.'
                    : 'Brevo did not accept the message.'}
              </p>
              <p className="mt-1 font-mono text-[12px]">
                outcome={sent.outcome} provider={sent.provider} attempts={sent.attempts}
              </p>
              {sent.detail ? <p className="mt-1 text-[12.5px]">{sent.detail}</p> : null}
              {sent.outcome === 'delivered' ? (
                <p className="mt-2 text-[12.5px]">
                  Accepted is not delivered. Confirm the message arrived, then open it and check{' '}
                  <strong>DKIM: PASS d=autodine.in</strong> in the original headers — that is what makes DMARC
                  pass on a shared Brevo IP.
                </p>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}
    </main>
  );
}

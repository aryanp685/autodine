'use client';

import Image from 'next/image';
import { useState } from 'react';
import { accountSecurityAction } from './actions';

type Session = { is_current: boolean; started_at: string; device: string | null };
type Factor = { id: string; label: string };
type Setup = { id: string; qr: string; secret: string };

function deviceLabel(agent: string | null) {
  const os = agent?.match(/iPhone|iPad|Android|Windows|Macintosh|Linux/i)?.[0];
  const browser = agent?.match(/Edg|Firefox|Chrome|Safari/i)?.[0];
  return [os, browser].filter(Boolean).join(' · ') || 'Device details unavailable';
}

const primary = 'min-h-11 rounded-xl bg-[var(--p-accent)] px-4 text-sm font-semibold text-[var(--p-on-accent)] disabled:opacity-50';
const secondary = 'min-h-11 px-2 text-sm font-semibold underline disabled:opacity-50';

export function AccountSecurity({ factors, sessions, destination, challenge }: {
  factors: Factor[];
  sessions: Session[] | null;
  destination: string;
  challenge: boolean;
}) {
  const [setup, setSetup] = useState<Setup | null>(null);
  const [selected, setSelected] = useState(factors[0]?.id ?? '');
  const [remove, setRemove] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [signedOut, setSignedOut] = useState(false);
  const enabled = factors.length > 0;
  const ready = sessions?.some((session) => session.is_current);
  const verifying = challenge || setup || remove;

  async function run(action: 'start' | 'verify' | 'cancel' | 'others') {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const factorId = setup?.id ?? selected;
      const result = action === 'cancel' && !setup
        ? { status: 'ok' as const }
        : await accountSecurityAction(action === 'verify'
          ? { action: remove ? 'remove' : 'verify', factorId, code }
          : action === 'cancel' ? { action, factorId } : { action });
      setCode('');
      if (result.status === 'failed') throw new Error();
      if (result.status === 'invalid') {
        setError('Verification failed. Check the current six-digit code and try again.');
      } else if (result.status === 'setup') {
        setSetup(result.setup);
      } else if (action === 'others') {
        setSignedOut(true);
        setConfirmLogout(false);
      } else if (action === 'cancel') {
        setSetup(null);
        setRemove(false);
      } else {
        setSetup(null);
        window.location.replace(challenge ? destination : '/account/security');
      }
    } catch {
      setError('The security service could not confirm this request. Refresh to check your account before retrying.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section className="space-y-3 rounded-2xl border border-hair bg-card p-5">
        <h2 className="font-semibold">Two-step verification</h2>
        {!challenge && !ready && (
          <p role="status" className="text-sm">Device checks are unavailable. Contact your administrator before setting up an authenticator.</p>
        )}
        {!verifying && ready && (
          <>
            <p className="text-sm">{enabled
              ? 'Your authenticator protects this account across all outlets.'
              : 'Add a code from an authenticator app at each new sign-in. Keep a secure backup of the setup key in case you lose your phone.'}</p>
            <button type="button" className={enabled ? secondary : primary} disabled={busy}
              onClick={() => enabled ? setRemove(true) : void run('start')}>
              {enabled ? 'Remove an authenticator' : 'Set up authenticator'}
            </button>
          </>
        )}
        {setup && (
          <>
            <p className="text-sm">Scan this code in your authenticator app. Keep the setup key private.</p>
            <Image unoptimized src={setup.qr} alt="Authenticator setup QR code" width={192} height={192} className="mx-auto bg-white p-2" />
            <details><summary className="cursor-pointer text-sm">Enter the key manually</summary><code className="break-all">{setup.secret}</code></details>
          </>
        )}
        {verifying && (
          <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); void run('verify'); }}>
            {remove && <p className="text-sm">Verify the authenticator to remove it. Removing your last factor turns off two-step verification.</p>}
            {!setup && factors.length > 1 && (
              <select className="block w-full rounded-xl border p-3" aria-label="Authenticator" value={selected} disabled={busy} onChange={e => setSelected(e.target.value)}>
                {factors.map((factor, index) => <option key={factor.id} value={factor.id}>{factor.label} ({index + 1})</option>)}
              </select>
            )}
            <label className="block text-sm">Six-digit authenticator code
              <input required pattern="[0-9]{6}" inputMode="numeric" autoComplete="one-time-code" maxLength={6}
                className="mt-2 block w-full rounded-xl border border-hair-strong p-3 text-lg tracking-widest"
                value={code} disabled={busy} onChange={e => setCode(e.target.value.replace(/[^0-9]/g, ''))} />
            </label>
            <button disabled={busy || code.length !== 6} className={primary}>{remove ? 'Verify and remove' : 'Verify code'}</button>
            {!challenge && <button className={secondary} disabled={busy} type="button" onClick={() => void run('cancel')}>Cancel</button>}
          </form>
        )}
      </section>
      {error && <p role="alert" className="text-sm text-[var(--p-due)]">{error}</p>}
      {!challenge && !verifying && (
        <section className="space-y-3 rounded-2xl border border-hair bg-card p-5">
          <h2 className="font-semibold">Signed-in devices</h2>
          {signedOut ? <p role="status">Other sessions signed out. Refresh to check current devices.</p> : (
            <>
              {ready && sessions && (
                <>
                  <p className="text-sm">Up to 50 recent sessions. Check any sign-in you don’t recognise and change your password if needed.</p>
                  <ul className="divide-y divide-hair text-sm">
                    {sessions.map((session, index) => (
                      <li key={index} className="py-2">
                        <strong>{session.is_current ? 'This session' : deviceLabel(session.device)}</strong>
                        <p>{new Date(session.started_at).toUTCString()}</p>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {confirmLogout ? (
                <>
                  <p className="text-sm">This signs your account out on other devices, including any shared kitchen and cashier screens.</p>
                  <button className={primary} disabled={busy} onClick={() => void run('others')}>Confirm sign-out</button>
                  <button className={secondary} disabled={busy} onClick={() => setConfirmLogout(false)}>Cancel</button>
                </>
              ) : <button disabled={busy} className={secondary} onClick={() => setConfirmLogout(true)}>Sign out other devices</button>}
            </>
          )}
        </section>
      )}
    </>
  );
}

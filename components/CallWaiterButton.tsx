'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { callWaiterAction } from '@/app/menu/waiter-actions';

/** Matches the 30-second re-ring / cooldown window enforced by public.call_waiter(). */
const RECALL_COOLDOWN_SECONDS = 30;

function requestKey(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  const hex = () => Math.floor(Math.random() * 0x1_0000).toString(16).padStart(4, '0');
  return `${hex()}${hex()}-${hex()}-4${hex().slice(1)}-${((8 + Math.floor(Math.random() * 4)).toString(16))}${hex().slice(1)}-${hex()}${hex()}${hex()}`;
}

/** A verified table guest can raise and re-ring a durable, idempotent staff request. */
export function CallWaiterButton() {
  const [pending, startTransition] = useTransition();
  const [hasCalledOnce, setHasCalledOnce] = useState(false);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [message, setMessage] = useState('');
  const requestKeyRef = useRef('');

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = setInterval(() => {
      setCooldownSeconds((prev) => {
        if (prev <= 1) {
          // Prepare a fresh idempotency key for the next intentional reminder tap.
          requestKeyRef.current = '';
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldownSeconds]);

  const locked = pending || cooldownSeconds > 0;

  const call = () => {
    if (locked) return;
    requestKeyRef.current ||= requestKey();
    setMessage('');
    startTransition(async () => {
      const result = await callWaiterAction(requestKeyRef.current);
      if (!result.ok) {
        // Keep requestKeyRef on transient failure so retries stay idempotent;
        // reset on cooldown refusal so the next tap gets a fresh key.
        if (result.error.toLowerCase().includes('wait a little')) {
          requestKeyRef.current = '';
          setCooldownSeconds(RECALL_COOLDOWN_SECONDS);
        }
        setMessage(result.error);
        return;
      }
      setHasCalledOnce(true);
      setCooldownSeconds(RECALL_COOLDOWN_SECONDS);
      setMessage(
        result.state === 'recalled'
          ? 'We have reminded a staff member for your table. Please wait.'
          : result.state === 'already_open'
            ? 'A staff member has already been called for this table. You can remind them again shortly.'
            : result.state === 'already_handled'
              ? 'This request was already handled.'
              : 'A staff member has been called. Please wait at your table.',
      );
    });
  };

  const label = pending
    ? 'Calling…'
    : cooldownSeconds > 0
      ? `Waiter called (${cooldownSeconds}s)`
      : hasCalledOnce
        ? 'Call waiter again'
        : 'Call a waiter';

  return (
    <div data-call-waiter="" className="inline-flex flex-col items-start">
      <button
        type="button"
        onClick={call}
        disabled={locked}
        aria-busy={pending || undefined}
        className="g-quiet inline-flex min-h-9 items-center justify-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12.5px] font-semibold text-gink transition-colors disabled:cursor-not-allowed disabled:opacity-65"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        {label}
      </button>
      {message ? <p role="status" className="mt-1.5 text-[12px] leading-[1.4] text-gink-64">{message}</p> : null}
    </div>
  );
}

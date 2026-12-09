'use client';

import { useRef, useState, useTransition } from 'react';
import { markSessionPaidAction } from '@/app/(staff)/dashboard/actions';
import { btn, chipClass, inputClass } from '@/components/owner/chrome';
import { COUNTER_METHODS, COUNTER_METHOD_LABEL, type CounterMethod } from '@/lib/payment-methods';

/**
 * Settlement control for the table's consolidated sitting. The staff member
 * first states how the guest actually paid — cash, card or UPI — so the
 * ledger, the sales analysis and the bill carry the real method instead of a
 * generic manual marker. A UPI transaction reference can be recorded when
 * available, but settlement must not depend on it.
 *
 * The controls come from the owner kit (`chipClass`, `btn`, `inputClass`), not
 * from hand-written colours: an earlier pass styled them with the marketing
 * palette, where `--color-ink` is a NEAR-WHITE surface tone, so the resting
 * "Card" and "UPI" labels rendered white on a pale pill and the action was a
 * black pill in an orange screen. Both read as broken on the owner surface.
 */
export function MarkSessionPaidButton({ sessionId, table }: { sessionId: string; table: string }) {
  const [pending, startTransition] = useTransition();
  const [method, setMethod] = useState<CounterMethod | null>(null);
  const [upiRef, setUpiRef] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const inFlight = useRef(false);

  const canSubmit = method !== null && !pending;

  function markPaid() {
    if (inFlight.current || !method) return;
    inFlight.current = true;
    setMessage('');
    setError('');

    startTransition(async () => {
      try {
        const result = await markSessionPaidAction(sessionId, method, upiRef);
        if (result.ok) {
          setMessage(`Marked paid (${COUNTER_METHOD_LABEL[method]}).`);
        } else {
          setError(result.error);
        }
      } catch {
        setError('Could not confirm the settlement. Refresh the table and verify its status before retrying.');
      } finally {
        inFlight.current = false;
      }
    });
  }

  return (
    <div className="flex w-full flex-col items-start gap-2 sm:max-w-[320px] sm:items-end">
      <p className="text-[10.5px] font-semibold text-gink-64">How did they pay?</p>
      <div role="radiogroup" aria-label={`How did the ${table} guest pay?`} className="flex flex-wrap gap-1.5">
        {COUNTER_METHODS.map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={method === m}
            data-mark-method={m}
            onClick={() => {
              setMethod((current) => (current === m ? null : m));
              setUpiRef('');
            }}
            className={`${chipClass(method === m)} h-8! px-3! text-[11.5px]! ${
              method === m
                ? 'bg-[var(--p-accent-deep)]! font-semibold text-[var(--p-on-ink)]!'
                : 'text-gink!'
            }`}
          >
            {COUNTER_METHOD_LABEL[m]}
          </button>
        ))}
      </div>
      {method === 'upi' && (
        <div className="w-full">
          <label htmlFor={`mark-upi-ref-${sessionId}`} className="sr-only">
            UPI transaction reference (optional)
          </label>
          <input
            id={`mark-upi-ref-${sessionId}`}
            type="text"
            value={upiRef}
            onChange={(event) => setUpiRef(event.target.value)}
            placeholder="UPI transaction reference (optional)"
            aria-label="UPI transaction reference (optional)"
            data-mark-upi-ref
            autoComplete="off"
            spellCheck={false}
            className={`${inputClass} h-9! text-[12.5px]!`}
          />
          <p className="mt-1 text-left text-[10.5px] leading-[1.4] text-gink-46">
            Optional — leave blank if the guest&rsquo;s TRN is not available.
          </p>
        </div>
      )}
      <button
        type="button"
        onClick={markPaid}
        aria-label={`Mark ${table} paid`}
        disabled={!canSubmit}
        data-mark-session-paid={sessionId}
        className={btn('accent', 'sm')}
      >
        {pending ? 'Saving…' : '✓ Mark paid'}
      </button>
      {message && (
        <p role="status" data-mark-paid-status={message} className="text-[11.5px] text-[var(--p-live)]">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="text-[11.5px] text-[var(--p-due)]">
          {error}
        </p>
      )}
    </div>
  );
}

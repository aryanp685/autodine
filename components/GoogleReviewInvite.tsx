'use client';

import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';

/**
 * The review invitation a guest sees once their order is PAID.
 *
 * THE RULES THIS COMPONENT EXISTS TO KEEP
 *
 * 1. Fairness. Every guest who paid gets the same invitation and the same
 *    destination. Nothing here reads the order total or any other sentiment
 *    signal, and the Google button opens for a 1-star and a 5-star alike.
 *    Google Business Profile guidance asks for exactly this: invite everyone.
 * 2. Honesty about the one thing we cannot do. Google's review form does not
 *    accept a pre-filled star value, so whatever the guest taps here is
 *    re-chosen on Google's own form. The sheet says so in one line instead
 *    of letting the tap imply a transfer that will not happen.
 * 3. A tap here is not thrown away. The stars and the optional note are
 *    submitted to the restaurant first (submit_order_review, authenticated
 *    by the guest token this screen already holds); the Google link is then
 *    still offered. Submitting and going to Google are independent actions:
 *    neither blocks the other, and a failed submit never blocks the exit.
 *
 * Why the sheet only appears when the restaurant has set a destination
 * (`reviewUrl`): a generic "find us on Google" link would send the guest
 * searching for the restaurant, which is the failure mode the product
 * explicitly rules out. No destination, no invitation.
 *
 * The sheet opens itself once per order. Dismissing it stores the order id in
 * localStorage so a status poll -- which re-renders this screen while the
 * kitchen works -- does not re-open it on every refresh.
 */

const STORAGE_PREFIX = 'autodine-review-invite-done:';

function GoogleG({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <path
        fill="#4285F4"
        d="M23.5 12.27c0-.85-.08-1.66-.22-2.45H12v4.64h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.56-5.17 3.56-8.81Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.96-1.07 7.94-2.91l-3.88-3c-1.07.72-2.45 1.15-4.06 1.15-3.13 0-5.78-2.11-6.72-4.96H1.27v3.1A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.28a7.2 7.2 0 0 1 0-4.56v-3.1H1.27a12 12 0 0 0 0 10.76l4.01-3.1Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.76 0 3.35.61 4.6 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.27 6.62l4.01 3.1C6.22 6.86 8.87 4.75 12 4.75Z"
      />
    </svg>
  );
}

const STAR_LABELS = ['Terrible', 'Poor', 'Okay', 'Good', 'Great'] as const;

const NOTE_LIMIT = 500;

type SubmitState =
  | { phase: 'idle' }
  | { phase: 'submitting' }
  | { phase: 'submitted' }
  | { phase: 'error'; message: string };

export function GoogleReviewInvite({
  orderId,
  restaurantName,
  reviewUrl,
  guestToken,
}: {
  orderId: string;
  restaurantName: string;
  reviewUrl: string;
  guestToken: string;
}) {
  const reduce = useReducedMotion();
  const storageKey = `${STORAGE_PREFIX}${orderId}`;
  const [open, setOpen] = useState(false);
  const [stars, setStars] = useState(0);
  const [note, setNote] = useState('');
  const [submit, setSubmit] = useState<SubmitState>({ phase: 'idle' });
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [reminder, setReminder] = useState<'ready' | 'shown' | 'seen'>('ready');

  useEffect(() => {
    let done = false;
    try {
      done = window.localStorage.getItem(storageKey) === '1';
    } catch {
      // Private modes reject storage. Showing the sheet again on the next
      // poll is the polite failure; blocking the paid guest is not.
    }
    if (!done) setOpen(true);
  }, [storageKey]);

  useEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, [open]);

  useEffect(() => {
    if (open) headingRef.current?.focus();
  }, [open, reminder, submit.phase]);

  function requestClose() {
    if (submit.phase === 'idle' && reminder === 'ready') {
      setReminder('shown');
      return;
    }
    dismiss();
  }

  function dismiss() {
    setOpen(false);
    try {
      window.localStorage.setItem(storageKey, '1');
    } catch {
      // Same private-mode trade: an unremembered dismissal is acceptable.
    }
  }

  async function handleSubmit() {
    if (stars < 1 || submit.phase === 'submitting' || submit.phase === 'submitted') return;
    setSubmit({ phase: 'submitting' });
    try {
      const response = await fetch('/menu/orders/review', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ orderId, token: guestToken, rating: stars, note }),
      });
      const payload = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!response.ok || !payload?.ok) {
        setSubmit({ phase: 'error', message: payload?.error ?? 'Could not save your review. Please try again.' });
        return;
      }
      setSubmit({ phase: 'submitted' });
    } catch {
      // The network failed, not the guest's intent. Keep the sheet in its
      // error state so a retry is one tap away; Google remains available.
      setSubmit({ phase: 'error', message: 'Could not save your review. Please try again.' });
    }
  }

  const starWord = stars > 0 ? STAR_LABELS[stars - 1] : null;
  const done = submit.phase === 'submitted';

  if (!open) return null;
  const asking = reminder === 'shown';
  const sending = submit.phase === 'submitting';
  const action = 'flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2';

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="review-invite-title"
      onCancel={dismiss}
      onClick={(event) => { if (event.target === event.currentTarget) requestClose(); }}
      style={{ border: 0 }}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-1.5rem)] max-w-md overflow-y-auto overscroll-contain rounded-3xl bg-card p-0 text-gink shadow-2xl backdrop:bg-black/50 backdrop:backdrop-blur-sm"
    >
      <motion.div
        initial={reduce ? false : { opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="g-review relative p-5 sm:p-7"
      >
        <button
          type="button"
          onClick={requestClose}
          aria-label="Close"
          className="absolute right-2 top-2 grid size-11 place-items-center rounded-full text-muted hover:bg-paper-deep hover:text-gink"
        >
          <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
        <header className="text-center">
          <p className="mx-8 break-words text-[11.5px] font-semibold uppercase tracking-widest text-muted">{restaurantName}</p>
          <h2 ref={headingRef} tabIndex={-1} id="review-invite-title" className="g-display mt-3 text-2xl leading-tight outline-none">
            {done ? 'Thank you for sharing' : asking ? 'A moment before you go?' : 'How was your meal?'}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            {done ? 'The team received your feedback privately.'
              : asking ? 'An honest Google review helps other diners decide where to eat.'
              : 'Share a public review or send a private note to the team.'}
          </p>
        </header>

        <a
          href={reviewUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={dismiss}
          style={{ backgroundColor: 'var(--g-cta)' }}
          className={`${action} mt-5 text-white hover:opacity-90`}
        >
          <span className="grid size-6 place-items-center rounded-full bg-white"><GoogleG className="size-4" /></span>
          Write a Google review
          <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M6 18 18 6M7 6h11v11" />
          </svg>
        </a>
        <p className="mt-2 text-center text-[12.5px] text-muted">
          {stars ? 'On Google, choose your stars again.' : 'Opens Google in a new tab.'}
        </p>

        {done || asking ? (
          <>
            {asking && (
              <button type="button" className={`${action} mt-3 border border-hair-strong hover:bg-paper-deep`} onClick={() => setReminder('seen')}>
                {stars || note ? 'Back to my feedback' : 'Give private feedback'}
              </button>
            )}
            <button type="button" onClick={dismiss} className={`${action} mt-2 text-muted hover:text-gink`}>
              {done ? 'Done' : 'Close without reviewing'}
            </button>
          </>
        ) : (
          <section aria-label="Private feedback" className="mt-5 border-t border-hair pt-4">
            <h3 className="text-center text-sm font-semibold">Private feedback for the team</h3>
            <div className="mx-auto mt-2 flex max-w-72 justify-between" role="group" aria-label="Choose how you would rate your visit">
              {[1, 2, 3, 4, 5].map((value) => (
                <motion.button
                  key={value}
                  type="button"
                  aria-pressed={stars === value}
                  aria-label={`${value} star${value > 1 ? 's' : ''}`}
                  disabled={sending}
                  onClick={() => setStars(value)}
                  whileTap={reduce ? undefined : { scale: 0.9 }}
                  className="grid size-11 place-items-center rounded-full transition-colors hover:bg-paper-deep aria-pressed:bg-[var(--g-cta-soft)]"
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"
                    className={`size-8 ${stars >= value ? 'fill-amber-400 text-amber-500' : 'fill-none text-muted'}`}>
                    <path d="m12 2 3.1 6.3 7 1-5.1 5 1.2 7-6.2-3.4-6.2 3.4 1.2-7-5.1-5 7-1Z" />
                  </svg>
                </motion.button>
              ))}
            </div>
            <p className="text-center text-[13px] font-medium text-muted" aria-live="polite">
              {starWord ?? 'Tap a star to rate your visit'}
            </p>
            <label className="mt-4 block text-[13px] font-medium">
              <span className="float-right text-muted tabular-nums" aria-hidden="true">{note.length}/{NOTE_LIMIT}</span>
              Note <span className="font-normal text-muted">(optional)</span>
              <textarea
                value={note}
                disabled={sending}
                onChange={(event) => setNote(event.target.value.slice(0, NOTE_LIMIT))}
                maxLength={NOTE_LIMIT}
                rows={2}
                placeholder="What stood out? What could be better?"
                style={{ fontFamily: 'inherit' }}
                className="mt-1.5 block w-full resize-none rounded-xl border border-hair-strong bg-paper px-3 py-2.5 text-base font-normal text-gink placeholder:text-muted"
              />
            </label>
            {submit.phase === 'error' && <p role="alert" className="mt-2 text-sm text-red-700">{submit.message}</p>}
            <button
              type="button"
              onClick={handleSubmit}
              disabled={!stars || sending}
              className={`${action} mt-3 border border-hair-strong hover:bg-paper-deep disabled:opacity-50`}
            >
              {sending ? 'Sending…' : 'Send private feedback'}
            </button>
          </section>
        )}
      </motion.div>
    </dialog>
  );
}

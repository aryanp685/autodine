'use client';

/**
 * The two Place order buttons on the pay screen, both honest about being busy.
 *
 * WHY THIS IS A COMPONENT AND NOT A `disabled` EXPRESSION
 *
 * Placing an order is a server action that redirects. Between the tap and the
 * redirect there is a real pause -- a database call that prices every line --
 * and nothing on the screen changed during it. So a guest taps again, and a
 * second order is written. The button said "Place order · ₹856" throughout.
 *
 * `useFormStatus` is the only honest source for that state: it is true from the
 * submit until the action settles, which is exactly the window in which a
 * second tap would be a duplicate. It has to be read by a component rendered
 * INSIDE the <form>, which is why both buttons live here and both are declared
 * as submits rather than as a button that calls the action itself.
 *
 * The docked bar and the bill each render one. They are the same form, so both
 * go busy together -- two buttons that disagree about whether the order is
 * being placed would be worse than no feedback at all.
 */

import { useFormStatus } from 'react-dom';
export function PlaceOrderButton({
  canOrder,
  form,
  variant,
}: {
  canOrder: boolean;
  /** The id of the form this button submits, when it is not a descendant. */
  form: string;
  /** `bill` sits in the summary card; `dock` is the pinned bar on a phone. */
  variant: 'bill' | 'dock';
}) {
  const { pending } = useFormStatus();

  const label = !canOrder
    ? 'Add items before checkout'
    : pending
      ? 'Placing your order…'
      : variant === 'dock'
        ? 'PLACE ORDER & PAY AT COUNTER'
        : 'PLACE ORDER & PAY AT COUNTER';

  return (
    <button
      type="submit"
      form={form}
      data-place-order={variant}
      className={[
        'inline-flex items-center justify-center gap-2 font-bold transition active:scale-[0.985] disabled:opacity-50',
        variant === 'dock'
          ? 'g-primary min-h-12 min-w-0 flex-1 rounded-full px-3.5 py-2 text-center text-[11px] leading-tight sm:px-5 sm:text-[12.5px]'
          : 'g-primary min-h-[54px] w-full rounded-full px-5 py-3 text-center text-[12.5px] leading-tight sm:text-[13.5px]',
      ].join(' ')}
      disabled={!canOrder || pending}
      aria-busy={pending || undefined}
    >
      {pending ? (
        <span
          aria-hidden="true"
          className="size-4 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent opacity-85"
        />
      ) : (
        <svg
          viewBox="0 0 24 24"
          width="18"
          height="18"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          className="hidden shrink-0 min-[360px]:inline-block"
          aria-hidden="true"
        >
          <path d="M6 3.5h12v17l-2.5-1.5-2 1.5-1.5-1.5-1.5 1.5-2-1.5L6 20.5z" strokeLinejoin="round" />
          <path d="M9 9h6M9 13h3.5M14.5 13.5l1.2 1.2 2.3-2.3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
      <span>{label}</span>
    </button>
  );
}

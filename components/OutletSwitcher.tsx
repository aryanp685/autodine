'use client';

import type { OutletOption } from '@/lib/outlets';

/**
 * The outlet picker in the dashboard bar.
 *
 * A plain form POST to /dashboard/outlet, not a server action: it works with
 * JavaScript disabled, it needs no client bundle beyond the auto-submit below,
 * and the handler re-validates the choice against the caller's memberships
 * instead of trusting what arrived.
 *
 * With one outlet there is nothing to switch between, so this renders the name
 * as text. A select with one option looks broken and invites a click that does
 * nothing.
 */
export function OutletSwitcher({
  outlets,
  activeId,
  next,
  variant = 'rail',
}: {
  outlets: OutletOption[];
  activeId: string;
  /** Where to come back to after switching. Always a path on this site. */
  next: string;
  /** `pill` embeds cleanly inside the warm cream top-bar venue pill. */
  variant?: 'rail' | 'pill';
}) {
  if (outlets.length === 0) return null;

  const active = outlets.find((outlet) => outlet.id === activeId) ?? outlets[0];

  if (outlets.length === 1) {
    return (
      <span
        title="This account has one outlet"
        className={variant === 'pill' ? 'truncate text-[13px] font-semibold text-gink' : 'text-[12.5px] text-rail-ink-64'}
      >
        {active.name}
      </span>
    );
  }

  return (
    <form
      method="post"
      action="/dashboard/outlet"
      className={variant === 'pill' ? 'flex h-full min-w-0 max-w-full items-center' : undefined}
    >
      <label className="sr-only" htmlFor="outlet-switcher">
        Outlet
      </label>
      <select
        id="outlet-switcher"
        name="outlet"
        title="Switch outlet"
        defaultValue={active.id}
        onChange={(event) => event.currentTarget.form?.requestSubmit()}
        className={
          variant === 'pill'
            ? 'shell-select h-full w-full min-w-0 max-w-[155px] text-[13px] font-semibold tracking-[-0.015em] text-gink sm:max-w-[230px]'
            : 'h-9 w-full rounded-[var(--p-r-chip)] border border-rail-line bg-rail-raised px-2.5 pr-7 text-[12.5px] text-rail-ink focus:border-[var(--p-accent)] focus:outline-none'
        }
      >
        {outlets.map((outlet) => (
          <option key={outlet.id} value={outlet.id}>
            {outlet.name}
          </option>
        ))}
      </select>
      <input type="hidden" name="next" value={next} />
      {/* Without JavaScript the select cannot submit itself. */}
      <noscript>
        <button
          type="submit"
          className={
            variant === 'pill'
              ? 'mr-7 shrink-0 text-[11.5px] font-medium text-gink-64 underline hover:text-gink'
              : 'mt-1.5 text-[11.5px] font-medium text-rail-ink-64 underline hover:text-rail-ink'
          }
        >
          Switch
        </button>
      </noscript>
    </form>
  );
}

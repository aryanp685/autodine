'use client';

import { useCallback, useMemo, useState } from 'react';
import { Empty, Notice, btn } from '@/components/owner/chrome';
import { loadSoldOutMenuAction, setItemSoldOutAction } from '@/app/(staff)/kitchen/actions';
import type { SoldOutDish, SoldOutMenu } from '@/lib/db/sold-out';

/**
 * The pass's 86 board: take a dish off the live menu the moment it runs out.
 *
 * Collapsed by default -- a cook mid-service is reading tickets, not the menu --
 * and the list is read when it opens, because the board can stay open for a
 * whole service and a stale list would 86 a dish that came back an hour ago.
 *
 * Every switch goes through set_item_sold_out, which re-checks the role and the
 * account's write gate in the database. A failed write is reverted here so the
 * row never shows a state the database refused.
 */
type Phase =
  | { status: 'closed' }
  | { status: 'loading' }
  | { status: 'ready'; menu: SoldOutMenu }
  | { status: 'error'; error: string };

export function SoldOutPanel() {
  const [phase, setPhase] = useState<Phase>({ status: 'closed' });
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const open = phase.status !== 'closed';

  const load = useCallback(async () => {
    setPhase({ status: 'loading' });
    setError('');
    const result = await loadSoldOutMenuAction();
    setPhase(
      result.ok ? { status: 'ready', menu: result.menu } : { status: 'error', error: result.error }
    );
  }, []);

  const toggle = useCallback(async (dish: SoldOutDish) => {
    const soldOut = dish.available;
    setError('');
    setNotice('');
    setBusy((current) => ({ ...current, [dish.id]: true }));

    // Optimistic: the cook tapped, and a 300ms wait on a busy pass reads as a
    // dead button. Reverted below if the database refuses.
    setPhase((current) =>
      current.status === 'ready'
        ? {
            status: 'ready',
            menu: {
              ...current.menu,
              dishes: current.menu.dishes.map((row) =>
                row.id === dish.id ? { ...row, available: !soldOut } : row
              ),
            },
          }
        : current
    );

    const result = await setItemSoldOutAction(dish.id, soldOut);

    setBusy((current) => {
      const next = { ...current };
      delete next[dish.id];
      return next;
    });

    if (!result.ok) {
      setError(result.error);
      setPhase((current) =>
        current.status === 'ready'
          ? {
              status: 'ready',
              menu: {
                ...current.menu,
                dishes: current.menu.dishes.map((row) =>
                  row.id === dish.id ? { ...row, available: soldOut } : row
                ),
              },
            }
          : current
      );
      return;
    }

    setNotice(
      result.available ? `${result.name} is back on the menu.` : `${result.name} is sold out.`
    );
  }, []);

  const menu = phase.status === 'ready' ? phase.menu : null;
  const locked = menu?.readOnlyReason ?? null;

  const filtered = useMemo(() => {
    const dishes = menu?.dishes ?? [];
    const needle = query.trim().toLowerCase();
    if (!needle) return dishes;
    return dishes.filter(
      (dish) =>
        dish.name.toLowerCase().includes(needle) || dish.category.toLowerCase().includes(needle)
    );
  }, [menu, query]);

  const groups = useMemo(() => {
    const byCategory = new Map<string, SoldOutDish[]>();
    for (const dish of filtered) {
      const list = byCategory.get(dish.category);
      if (list) list.push(dish);
      else byCategory.set(dish.category, [dish]);
    }
    return [...byCategory.entries()];
  }, [filtered]);

  const soldOutCount = menu?.dishes.filter((dish) => !dish.available).length ?? 0;

  return (
    <section
      aria-label="Sold out"
      className="rounded-[var(--p-r-block)] border border-hair bg-paper"
      data-sold-out-panel
    >
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-gink">Sold out</p>
          <p className="mt-0.5 text-[11.5px] text-gink-64">
            {open && menu
              ? soldOutCount === 0
                ? 'Every dish on the live menu is available.'
                : `${soldOutCount} dish${soldOutCount === 1 ? '' : 'es'} off the menu right now.`
              : 'Take a dish off the menu the moment it runs out.'}
          </p>
        </div>
        <button
          type="button"
          aria-expanded={open}
          aria-controls="kitchen-sold-out-list"
          onClick={() => {
            if (open) {
              setPhase({ status: 'closed' });
              setQuery('');
              setError('');
              setNotice('');
            } else {
              void load();
            }
          }}
          className={btn('quiet', 'sm')}
        >
          {open ? 'Close' : 'Open'}
        </button>
      </div>

      {open && (
        <div id="kitchen-sold-out-list" className="border-t border-hair px-4 py-3">
          {phase.status === 'loading' && (
            <p role="status" className="py-4 text-center text-[12.5px] text-gink-64">
              Reading the menu…
            </p>
          )}

          {phase.status === 'error' && (
            <div className="flex flex-wrap items-center justify-between gap-3 py-2">
              <p role="alert" className="text-[12.5px] text-gink-64">
                {phase.error}
              </p>
              <button type="button" onClick={() => void load()} className={btn('quiet', 'sm')}>
                Try again
              </button>
            </div>
          )}

          {menu && locked === 'plan' && (
            <Notice role="status" tone="accent" className="mb-3"
              label={<strong className="text-[12.5px] font-semibold text-gink">The menu is read-only.</strong>}
            >
              Your plan has ended, so dishes cannot be marked sold out. Renew the plan and the
              switches come back.
            </Notice>
          )}

          {menu && locked === null && (
            <label className="mb-3 block">
              <span className="sr-only">Find a dish</span>
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Find a dish"
                className="h-11 w-full rounded-[var(--p-r-block)] border border-hair bg-paper px-3.5 text-[13px] text-gink placeholder:text-gink-46 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--p-accent)]"
              />
            </label>
          )}

          {menu && query.trim() && filtered.length === 0 && (
            <p className="py-3 text-[12.5px] text-gink-64">
              No dish on the live menu matches “{query.trim()}”.
            </p>
          )}

          {menu && menu.dishes.length === 0 && (
            <Empty>
              No dishes are on the live menu yet. Publish a menu and its dishes appear here.
            </Empty>
          )}

          {menu && groups.length > 0 && (
            <div className="max-h-[52vh] overflow-y-auto">
              {groups.map(([category, dishes]) => (
                <div key={category} className="py-1">
                  <p className="px-1 pb-1 text-[11px] font-semibold tracking-[0.06em] text-gink-46 uppercase">
                    {category}
                  </p>
                  <ul className="divide-y divide-hair">
                    {dishes.map((dish) => {
                      const isSoldOut = !dish.available;
                      const pending = Boolean(busy[dish.id]);
                      return (
                        <li
                          key={dish.id}
                          className="flex min-h-12 flex-wrap items-center justify-between gap-2 px-1 py-1.5"
                        >
                          <span
                            className={[
                              'min-w-0 flex-1 text-[13px]',
                              isSoldOut ? 'text-gink-46 line-through' : 'text-gink',
                            ].join(' ')}
                          >
                            {dish.name}
                          </span>
                          <button
                            type="button"
                            aria-pressed={isSoldOut}
                            aria-label={`${dish.name}: ${isSoldOut ? 'sold out' : 'available'}`}
                            disabled={pending || locked !== null}
                            onClick={() => void toggle(dish)}
                            className={[
                              'inline-flex h-11 min-w-[92px] shrink-0 items-center justify-center rounded-full border px-3 text-[12px] font-semibold transition-colors',
                              'focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--p-accent)]',
                              isSoldOut
                                ? 'border-[var(--p-due)] bg-[var(--p-due-soft)] text-[var(--p-due)]'
                                : 'border-hair bg-paper text-gink-64 hover:text-gink',
                              pending || locked !== null ? 'opacity-60' : '',
                            ].join(' ')}
                          >
                            {pending ? 'Saving…' : isSoldOut ? 'Sold out' : 'Available'}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          )}

          {notice && (
            <p role="status" className="pt-2 text-[12px] text-gink-64">
              {notice}
            </p>
          )}
          {error && (
            <p role="alert" className="pt-2 text-[12px] text-[var(--p-due)]">
              {error}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

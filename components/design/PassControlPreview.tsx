import Link from 'next/link';
import { BillingBoard, GuestBoard, KitchenBoard, TablesBoard } from './boards';
import { BellMenu } from './BellMenu';
import { ServiceBoard } from './ServiceBoard';
import { Chip, Eyebrow, Panel, PanelHead } from './ui';
import { FOCUS } from './style';
import { service } from './pass-data';
import type { View } from './view';

const nav: { id: View; label: string; meta: string }[] = [
  { id: 'service', label: 'Service board', meta: 'Live' },
  { id: 'tables', label: 'Tables', meta: '6 seated' },
  { id: 'kitchen', label: 'Kitchen', meta: '4' },
  { id: 'billing', label: 'Billing', meta: '2' },
  { id: 'guest', label: 'Guest ordering', meta: '' },
];

const titles: Record<View, string> = {
  service: 'Service board',
  tables: 'Tables',
  kitchen: 'Kitchen',
  billing: 'Billing',
  guest: 'Guest ordering',
};

export interface PreviewState {
  view: View;
  table: string;
  ready?: string;
  done?: string;
  cart: Record<number, number>;
  paid: boolean;
  error: boolean;
}

/**
 * The section and its demo state are query parameters, so every control on this
 * page is a server-rendered link. A tap answers on the first paint instead of
 * waiting for React to hydrate, and any URL can be shared or screenshotted and
 * still show the same thing.
 */
export function PassControlPreview({ state }: { state: PreviewState }) {
  const { view } = state;

  return (
    <div data-surface="pass" className="min-h-dvh bg-paper text-gink">
      <a
        href="#pass-main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-g focus:bg-accent focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-[color:var(--p-on-accent)]"
      >
        Skip to content
      </a>

      <div className="mx-auto flex w-full max-w-[1400px]">
        <div className="min-w-0 flex-1">
          <header className="sticky top-0 z-20 border-b border-hair bg-paper">
            <BellMenu>
              <div className="min-w-0 flex-1">
                <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-gink-46">
                  {service.outlet} · {service.area}
                </p>
                <h2 className="mt-0.5 truncate text-base font-semibold tracking-tight text-[color:var(--p-heading)]">
                  {titles[view]}
                </h2>
              </div>
              <span className="hidden items-center gap-1.5 rounded-g border border-hair bg-card px-2.5 py-1.5 text-xs font-medium text-gink-64 sm:inline-flex">
                {service.date}
              </span>
              <Chip tone="ready" dot>
                Live service
              </Chip>
              <span
                className="grid size-9 place-items-center rounded-full bg-paper-deep text-xs font-semibold text-gink"
                aria-hidden="true"
              >
                AK
              </span>
            </BellMenu>
            <div className="lg:hidden">
              <MobileNav view={view} />
            </div>
          </header>

          <main id="pass-main" className="px-4 pb-16 pt-5 sm:px-6 sm:pt-6">
            <p className="mb-5 flex flex-wrap items-center gap-2 rounded-g border border-[color:var(--p-accent)]/25 bg-[color:var(--p-accent-wash)] px-3 py-2 text-xs text-gink-64">
              <span className="font-semibold text-[color:var(--p-accent-ink)]">Pass Control preview</span>
              Sample service data, no connection to a live restaurant. Nothing on this page reads or writes your
              database.
            </p>

            {view === 'service' ? <ServiceBoard /> : null}
            {view === 'tables' ? <TablesBoard selected={state.table} /> : null}
            {view === 'kitchen' ? <KitchenBoard ready={state.ready} done={state.done} /> : null}
            {view === 'billing' ? <BillingBoard paid={state.paid} error={state.error} /> : null}
            {view === 'guest' ? <GuestBoard cart={state.cart} /> : null}

            <StateGallery />
          </main>
        </div>

        <SideRail view={view} />
      </div>
    </div>
  );
}

function SideRail({ view }: { view: View }) {
  return (
    <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-hair bg-rail lg:order-first lg:flex">
      <div className="px-5 py-5">
        <div className="flex items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-g bg-accent text-sm font-bold text-[color:var(--p-on-accent)]">
            A
          </span>
          <div>
            <p className="text-sm font-semibold tracking-tight text-[color:var(--p-heading)]">AutoDine</p>
            <p className="text-[0.6875rem] font-medium uppercase tracking-[0.14em] text-gink-46">Pass control</p>
          </div>
        </div>
      </div>
      <nav aria-label="Preview sections" className="flex-1 space-y-1 px-3">
        {nav.map((item) => {
          const active = item.id === view;
          return (
            <Link
              key={item.id}
              href={`/design?view=${item.id}`}
              aria-label={item.label}
              role="button"
              prefetch={false}
              aria-current={active ? 'page' : undefined}
              className={`flex w-full items-center justify-between gap-2 rounded-g px-3 py-2 text-sm font-medium transition-colors ${FOCUS} ${
                active
                  ? 'bg-rail-active text-rail-active-ink'
                  : 'text-rail-ink-64 hover:bg-rail-hover hover:text-rail-ink'
              }`}
            >
              <span>{item.label}</span>
              {item.meta ? (
                <span
                  className={`text-[0.6875rem] tabular-nums ${
                    active ? 'font-semibold opacity-70' : 'text-rail-ink-40'
                  }`}
                >
                  {item.meta}
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>
      <div className="border-t border-rail-line px-5 py-4">
        <p className="text-xs font-medium text-rail-ink">Anita K.</p>
        <p className="text-[0.6875rem] text-rail-ink-40">Floor manager · Indiranagar</p>
        <p className="mt-3 text-[0.6875rem] leading-relaxed text-rail-ink-40">Preview build · 2026-11-29</p>
      </div>
    </aside>
  );
}

function MobileNav({ view }: { view: View }) {
  return (
    <nav aria-label="Preview sections" className="flex gap-1 overflow-x-auto px-3 pb-2">
      {nav.map((item) => {
        const active = item.id === view;
        return (
          <Link
            key={item.id}
            href={`/design?view=${item.id}`}
            aria-label={item.label}
            role="button"
            prefetch={false}
            aria-current={active ? 'page' : undefined}
            className={`shrink-0 rounded-g px-3 py-1.5 text-xs font-semibold transition-colors ${FOCUS} ${
              active ? 'bg-rail-active text-rail-active-ink' : 'text-gink-64 hover:bg-gink-07'
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

/* ------------------------------------------------------------ state gallery */

function StateGallery() {
  return (
    <section id="states" className="mt-10 scroll-mt-24">
      <Eyebrow>Every state, same room</Eyebrow>
      <h2 className="mt-2 text-xl font-semibold tracking-tight text-[color:var(--p-heading)]">
        Loading, empty, error and success are designed, not defaulted
      </h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Panel>
          <PanelHead title="Loading" meta="Skeleton, not a spinner" />
          <div className="space-y-2.5 p-4">
            <div className="pc-skel h-4 w-2/3" />
            <div className="pc-skel h-3 w-full" />
            <div className="pc-skel h-3 w-5/6" />
            <div className="pc-skel h-9 w-full" />
          </div>
        </Panel>
        <Panel>
          <PanelHead title="Empty" meta="Nothing open right now" />
          <div className="p-4">
            <p className="text-sm font-medium text-gink">No tickets on the pass</p>
            <p className="mt-1 text-xs text-gink-46">
              The next guest order appears here the moment it lands, with a voice call in the kitchen.
            </p>
            <div className="mt-3 h-9 rounded-g border border-dashed border-hair-strong" aria-hidden="true" />
          </div>
        </Panel>
        <Panel>
          <PanelHead title="Error" meta="Nothing was saved" />
          <div
            role="alert"
            className="m-4 rounded-g border border-[color:var(--p-due)]/25 bg-[color:var(--p-due-soft)] px-3 py-2.5"
          >
            <p className="text-xs font-semibold text-[color:var(--p-due)]">Bill could not be issued</p>
            <p className="mt-1 text-xs text-gink-64">
              The tax profile is not active for this outlet. Nothing was charged and the ticket is unchanged.
            </p>
          </div>
        </Panel>
        <Panel>
          <PanelHead title="Success" meta="Stated once, then gone" />
          <div
            role="status"
            className="m-4 rounded-g border border-[color:var(--p-live)]/25 bg-[color:var(--p-live-soft)] px-3 py-2.5"
          >
            <p className="text-xs font-semibold text-[color:var(--p-live)]">Payment recorded</p>
            <p className="mt-1 text-xs text-gink-64">
              ₹1,240.00 settled by UPI and cash. The bill is final and a duplicate reprint is marked.
            </p>
          </div>
        </Panel>
      </div>
    </section>
  );
}

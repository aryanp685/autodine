'use client';

import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import Link from 'next/link';
import { BrandMark } from '@/components/BrandMark';
import { BotanicalSprig, VenueAvatar } from '@/components/GuestDecor';

export type GuestStep = 'menu' | 'cart' | 'pay' | 'placed';

export const GUEST_STEPS: ReadonlyArray<{ key: GuestStep; label: string }> = [
  { key: 'menu', label: 'Menu' },
  { key: 'cart', label: 'Cart' },
  { key: 'pay', label: 'Pay' },
  { key: 'placed', label: 'Placed' },
];

export function GuestFlow({
  step,
  venue,
  tagline,
  logoUrl,
  table,
  showTableInHeader = true,
  back,
  headerRight,
  hideVisibleSteps = false,
  children,
  dock,
  tabs,
  docked,
  style,
  brandAttrs,
}: {
  step?: GuestStep;
  venue?: string | null;
  tagline?: string | null;
  logoUrl?: string | null;
  table?: string | null;
  /** Hide visual table badge in header when the screen displays it inside Order Summary (keeps data-flow-table accessible). */
  showTableInHeader?: boolean;
  back?: { href: string; label: string } | null;
  /** Optional custom right-side control inside the floating header pill (e.g. Clear Cart, Menu drawer). */
  headerRight?: ReactNode;
  /** Hide step indicator visually while keeping the accessible sr-only progress list. */
  hideVisibleSteps?: boolean;
  children: ReactNode;
  dock?: ReactNode;
  tabs?: ReactNode;
  style?: CSSProperties;
  docked?: boolean;
  brandAttrs?: Record<string, string>;
}) {
  const currentIndex = step ? GUEST_STEPS.findIndex((entry) => entry.key === step) : -1;
  const position = currentIndex + 1;
  const hasDock = Boolean(dock || docked);
  const hasTabs = Boolean(tabs);
  const stepsSrOnly = Boolean(headerRight) || hideVisibleSteps;

  // The numbers are only an SSR/no-JavaScript fallback. Once the shelf is in
  // the DOM, reserve its measured height instead of assuming that two rows
  // always have the same height across devices, fonts, zoom and safe areas.
  const TABS_SPACE = 78;
  const DOCK_SPACE = 76;
  const fallbackPadding = 14 + (hasDock ? DOCK_SPACE : 0) + (hasTabs ? TABS_SPACE : 0);
  const flowRootRef = useRef<HTMLDivElement>(null);
  const [measuredShelfHeight, setMeasuredShelfHeight] = useState<number | null>(null);

  useEffect(() => {
    const root = flowRootRef.current;
    if (!root) return;

    // Checkout owns a compact fixed bar inside its form rather than the shared
    // GuestFlow shelf. Measure that bar through the same contract; all other
    // screens use the shared [data-flow-shelf] wrapper below.
    const shelf =
      root.querySelector<HTMLElement>('[data-flow-shelf]') ??
      root.querySelector<HTMLElement>('[data-co-bar]');
    if (!shelf) {
      setMeasuredShelfHeight(null);
      return;
    }

    const measure = () => {
      const height = Math.ceil(shelf.getBoundingClientRect().height);
      setMeasuredShelfHeight((current) => (current === height ? current : height));
    };

    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(shelf);
    window.addEventListener('resize', measure, { passive: true });
    const visualViewport = window.visualViewport;
    visualViewport?.addEventListener('resize', measure);

    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
      visualViewport?.removeEventListener('resize', measure);
    };
  }, [hasDock, hasTabs]);

  return (
    <div
      ref={flowRootRef}
      data-flow-root=""
      data-flow-docked={hasDock ? 'true' : undefined}
      {...brandAttrs}
      className="min-h-dvh text-gink antialiased"
      style={{
        ...style,
        paddingBottom:
          measuredShelfHeight === null
            ? `calc(${fallbackPadding}px + env(safe-area-inset-bottom))`
            : `calc(${measuredShelfHeight + 14}px)`,
      }}
    >
      {/* Subtle botanical leaf corner flourishes matching the warm cream paper */}
      <BotanicalSprig
        className="fixed -top-4 -right-5 z-0 size-28 opacity-45 sm:size-36"
        flip
      />
      <BotanicalSprig className="fixed bottom-16 -left-6 z-0 size-28 opacity-40 sm:size-36" />
      <BotanicalSprig
        className="fixed -right-6 bottom-12 z-0 size-24 opacity-35 sm:size-32"
        flip
      />

      <div className="sticky top-0 z-30 mx-auto w-full max-w-[720px] px-3 pt-2.5 pb-1">
        <header data-flow-chrome="header" className="w-full">
          <div className="flex h-[56px] w-full items-center gap-2.5 px-3 sm:px-4">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              {back ? (
                <Link
                  href={back.href}
                  data-flow-back=""
                  aria-label={back.label}
                  className="-ml-1 grid size-8 shrink-0 place-items-center rounded-full text-gink-80 transition hover:bg-gink-07 hover:text-gink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--g-cta)]"
                >
                  <svg
                    viewBox="0 0 24 24"
                    width="18"
                    height="18"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    aria-hidden="true"
                  >
                    <path d="M14.5 5.5L8 12l6.5 6.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </Link>
              ) : null}

              {venue ? (
                <VenueAvatar name={venue} logoUrl={logoUrl} size={36} />
              ) : (
                <Link
                  href="/"
                  aria-label="AutoDine"
                  className="grid size-9 shrink-0 place-items-center rounded-full bg-paper-deep text-gink ring-1 ring-black/5"
                >
                  <BrandMark size={20} />
                </Link>
              )}

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span
                    className="g-serif truncate text-[16px] leading-tight font-bold tracking-[-0.015em] text-gink"
                    title={venue ?? 'AutoDine'}
                  >
                    {venue || 'AutoDine'}
                  </span>
                  {table ? (
                    <span
                      data-flow-table=""
                      className={showTableInHeader ? 'g-badge shrink-0' : 'sr-only'}
                    >
                      {table}
                    </span>
                  ) : null}
                </div>
                {tagline ? (
                  <p className="m-0 truncate text-[11px] leading-tight text-gink-46">{tagline}</p>
                ) : null}
              </div>
            </div>

            {step ? (
              <ol
                data-flow-steps=""
                aria-label={`Step ${position} of ${GUEST_STEPS.length}`}
                className={stepsSrOnly ? 'sr-only' : 'ml-auto flex shrink-0 items-center gap-1.5 pr-0.5'}
              >
                {GUEST_STEPS.map((entry, index) => {
                  const state = index < currentIndex ? 'done' : index === currentIndex ? 'now' : 'todo';
                  return (
                    <li
                      key={entry.key}
                      data-flow-step={state}
                      aria-current={index === currentIndex ? 'step' : undefined}
                      className="h-[5px] w-4 rounded-full transition-all sm:w-5"
                      style={{
                        backgroundColor:
                          state === 'done' || state === 'now'
                            ? 'var(--g-cta)'
                            : 'rgba(217, 167, 106, 0.35)',
                      }}
                    >
                      <span className="sr-only">
                        {entry.label}
                        {index === currentIndex ? ' — you are here' : ''}
                      </span>
                    </li>
                  );
                })}
              </ol>
            ) : null}

            {headerRight ? <div className="ml-auto shrink-0">{headerRight}</div> : null}
          </div>
        </header>
      </div>

      <main className="relative z-10 mx-auto w-full max-w-[720px]">{children}</main>

      {dock || tabs ? (
        <div
          data-flow-shelf=""
          className="fixed inset-x-0 bottom-0 z-40"
          style={{ bottom: 0 }}
        >
          <div data-flow-chrome="shelf" className="w-full">
            {dock ? (
              <div
                data-flow-dock=""
                className="mx-auto w-full max-w-[720px] px-3 pt-2.5 pb-2"
              >
                <div data-flow-chrome="dock" className="flex w-full items-center gap-3">
                  {dock}
                </div>
              </div>
            ) : null}

            {tabs ? (
              <div data-shelf-divider={dock ? '' : undefined}>{tabs}</div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

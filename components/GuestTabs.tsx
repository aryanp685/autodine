'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { useCart } from '@/components/CartProvider';

export type GuestTab = 'menu' | 'cart' | 'orders';

export function GuestTabs({ slug, active }: { slug?: string | null; active: GuestTab }) {
  const cart = useCart();
  const withSlug = (path: string) => (slug ? `${path}?s=${encodeURIComponent(slug)}` : path);
  const count = cart.ready ? cart.count : 0;
  const reduce = useReducedMotion();
  const motionOn = !reduce;

  const tabs: ReadonlyArray<{ key: GuestTab; label: string; href: string; icon: (current: boolean) => ReactNode }> = [
    {
      key: 'menu',
      label: 'Menu',
      href: withSlug('/menu'),
      icon: (current) => (
        <svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
          <circle cx="12" cy="6.2" r="1.5" fill={current ? 'currentColor' : 'none'} />
          <path
            d="M4 16a8 8 0 0 1 16 0"
            fill={current ? 'currentColor' : 'none'}
            fillOpacity={current ? 0.9 : 0}
            strokeLinecap="round"
          />
          <path d="M2.5 18.8h19" strokeLinecap="round" />
        </svg>
      ),
    },
    {
      key: 'cart',
      label: 'Cart',
      href: withSlug('/menu/cart'),
      icon: () => (
        <svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
          <path d="M3.5 5h2.2l2.4 9.5h8.9L19.6 8H6.8" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="9.6" cy="18.3" r="1.4" fill="currentColor" stroke="none" />
          <circle cx="16.4" cy="18.3" r="1.4" fill="currentColor" stroke="none" />
        </svg>
      ),
    },
    {
      key: 'orders',
      label: 'Orders',
      href: withSlug('/menu/orders'),
      icon: () => (
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
          <rect x="5.5" y="3.5" width="13" height="17" rx="2.2" strokeLinejoin="round" />
          <path d="M9 8.5h6M9 12.2h6M9 15.8h4" strokeLinecap="round" />
        </svg>
      ),
    },
  ];

  return (
    <nav
      aria-label="Your order"
      data-gtab-bar=""
      className="mx-auto w-full max-w-[720px] px-3 pt-1.5 pb-1.5"
    >
      <div className="grid w-full grid-cols-3 gap-1">
        {tabs.map((tab) => {
          const current = tab.key === active;
          return (
            <Link
              key={tab.key}
              href={tab.href}
              data-gtab={tab.key}
              data-gtab-active={current ? 'true' : undefined}
              aria-current={current ? 'page' : undefined}
              className={[
                'group relative flex flex-col items-center gap-0.5 rounded-[14px] pt-1 pb-1.5 text-[11px] font-semibold tracking-[0.01em] transition-colors active:scale-[0.94]',
                current ? 'g-accent-text' : 'text-gink-64 hover:text-gink',
              ].join(' ')}
            >
              <span className="relative grid size-8 place-items-center">
                {tab.icon(current)}
                {tab.key === 'cart' && count > 0 ? (
                  <motion.span
                    key={count}
                    data-gtab-badge=""
                    aria-label={`${count} ${count === 1 ? 'item' : 'items'} in cart`}
                    initial={motionOn ? { scale: 0.65 } : false}
                    animate={motionOn ? { scale: 1 } : undefined}
                    transition={{ type: 'spring', stiffness: 520, damping: 20 }}
                    className="g-accent-bg tnum absolute -top-0.5 -right-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full px-1 text-[10px] leading-none font-bold ring-2 ring-[var(--g-panel-solid)]"
                  >
                    {count > 99 ? '99+' : count}
                  </motion.span>
                ) : null}
              </span>
              <span>{tab.label}</span>
              {current ? (
                <span
                  aria-hidden="true"
                  className="mt-0.5 h-[2.5px] w-11 rounded-full"
                  style={{ backgroundColor: 'var(--brand-primary, var(--g-cta))' }}
                />
              ) : (
                <span aria-hidden="true" className="mt-0.5 h-[2.5px] w-11" />
              )}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

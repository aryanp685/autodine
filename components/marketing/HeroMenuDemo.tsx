'use client';

import Image from 'next/image';
import { useState } from 'react';

/**
 * Interactive guest menu preview framed inside the hero smartphone.
 *
 * Matches the reference hero phone screen cleanly on first paint (The Urban
 * Table · Table 05 · All / Starters / Mains / Desserts · Butter Chicken,
 * Paneer Tikka, Masala Pasta) while letting visitors filter tabs and tap +
 * to build a sample order.
 */

type Category = 'all' | 'starters' | 'mains' | 'desserts';

const TABS: { id: Category; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'starters', label: 'Starters' },
  { id: 'mains', label: 'Mains' },
  { id: 'desserts', label: 'Desserts' },
];

const FEATURED_DISHES = [
  {
    id: 'butter-chicken',
    name: 'Butter Chicken',
    price: 369,
    img: '/img/dishes/butter-chicken.jpg',
    category: 'mains' as const,
  },
  {
    id: 'paneer-tikka',
    name: 'Paneer Tikka',
    price: 249,
    img: '/img/dishes/paneer-tikka.jpg',
    category: 'starters' as const,
  },
  {
    id: 'masala-pasta',
    name: 'Masala Pasta',
    price: 299,
    img: '/img/dishes/masala-pasta.jpg',
    category: 'mains' as const,
  },
];

const EXTRA_DISHES = [
  {
    id: 'hara-bhara',
    name: 'Hara Bhara Kebab',
    price: 219,
    img: '/img/dishes/hara-bhara-kebab.jpg',
    category: 'starters' as const,
  },
  {
    id: 'gulab-jamun',
    name: 'Gulab Jamun',
    price: 149,
    img: '/img/dishes/gulab-jamun.jpg',
    category: 'desserts' as const,
  },
  {
    id: 'rasmalai',
    name: 'Kesar Rasmalai',
    price: 179,
    img: '/img/dishes/rasmalai.jpg',
    category: 'desserts' as const,
  },
];

const ALL_DISHES = [...FEATURED_DISHES, ...EXTRA_DISHES];

function toggleItem(cart: Record<string, number>, id: string) {
  const next = { ...cart };
  if (next[id]) delete next[id];
  else next[id] = 1;
  return next;
}

export function HeroMenuDemo() {
  const [tab, setTab] = useState<Category>('all');
  const [cart, setCart] = useState<Record<string, number>>({});
  const [interacted, setInteracted] = useState(false);

  const visible =
    tab === 'all'
      ? FEATURED_DISHES
      : ALL_DISHES.filter((dish) => dish.category === tab);

  const count = Object.values(cart).reduce((sum, qty) => sum + qty, 0);
  const total = ALL_DISHES.reduce((sum, dish) => sum + (cart[dish.id] ?? 0) * dish.price, 0);

  return (
    <div
      className="relative mx-auto w-full select-none"
      data-menu-demo
      role="group"
      aria-label="Interactive demo of the guest menu"
    >
      {/* Realistic dark metallic iPhone bezel */}
      <div className="relative rounded-[38px] bg-gradient-to-br from-[#3a3835] via-[#121312] to-[#2c2b29] p-[3px] shadow-[0_40px_85px_-22px_rgba(9,28,22,0.68),0_14px_30px_-14px_rgba(9,28,22,0.45)] sm:rounded-[46px]">
        {/* Side hardware button details */}
        <span aria-hidden="true" className="absolute -left-[3px] top-[96px] h-7 w-[3px] rounded-l-full bg-[#2b2a28] sm:top-[106px] sm:h-8" />
        <span aria-hidden="true" className="absolute -left-[3px] top-[138px] h-10 w-[3px] rounded-l-full bg-[#2b2a28] sm:top-[152px] sm:h-12" />
        <span aria-hidden="true" className="absolute -right-[3px] top-[122px] h-14 w-[3px] rounded-r-full bg-[#2b2a28] sm:top-[136px] sm:h-16" />

        <div className="rounded-[35px] bg-[#0e0f0e] p-[7px] sm:rounded-[43px] sm:p-[9px]">
          <div className="relative overflow-hidden rounded-[29px] bg-[#FCF7EF] text-[#112822] sm:rounded-[35px]">
            {/* Top speaker hairline */}
            <span
              aria-hidden="true"
              className="absolute left-1/2 top-[6px] h-[3.5px] w-12 -translate-x-1/2 rounded-full bg-[#1a1c1b]/18 sm:w-14"
            />

            {/* Status bar */}
            <div className="flex items-center justify-between px-4 pb-1 pt-3.5 text-[11px] font-semibold tracking-tight text-[#162822] sm:px-6 sm:pt-4 sm:text-[12px]">
              <span className="tnum">9:41</span>
              <span aria-hidden="true" className="flex items-center gap-1.5 text-[#162822]">
                {/* Signal bars */}
                <svg viewBox="0 0 16 11" width="15" height="10" fill="currentColor">
                  <rect x="0" y="7.5" width="2.6" height="3.5" rx="0.8" />
                  <rect x="4" y="5.5" width="2.6" height="5.5" rx="0.8" />
                  <rect x="8" y="3" width="2.6" height="8" rx="0.8" />
                  <rect x="12" y="0.5" width="2.6" height="10.5" rx="0.8" />
                </svg>
                {/* Wi-Fi */}
                <svg viewBox="0 0 15 11" width="14" height="10" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
                  <path d="M1.5 3.6a9.5 9.5 0 0 1 12 0" />
                  <path d="M4 6.4a5.8 5.8 0 0 1 7 0" />
                  <circle cx="7.5" cy="9.2" r="1.1" fill="currentColor" stroke="none" />
                </svg>
                {/* Battery */}
                <svg viewBox="0 0 22 11" width="21" height="10" fill="none">
                  <rect x="0.7" y="1.1" width="18" height="8.8" rx="2.4" stroke="currentColor" strokeWidth="1.2" />
                  <rect x="2.4" y="2.8" width="13.5" height="5.4" rx="1.2" fill="currentColor" />
                  <rect x="19.6" y="3.7" width="1.7" height="3.6" rx="0.8" fill="currentColor" opacity="0.65" />
                </svg>
              </span>
            </div>

            {/* Restaurant header */}
            <div className="flex items-center justify-between px-4 pb-2.5 pt-2.5 sm:px-5 sm:pb-3 sm:pt-3.5">
              <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
                <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center text-[#FF6B1A] sm:size-8">
                  <svg viewBox="0 0 24 24" width="21" height="21" fill="currentColor">
                    <path d="M11.6 2.5c.8 0 1.5.7 1.5 1.5v5.6l.5-.1c.8-.2 1.6.2 1.9.9l.4-.1c.8-.2 1.6.3 1.9 1.1.7-.1 1.4.4 1.6 1.2l.4 2.1c.4 2.2-.3 4.5-1.9 6-.9.8-2.1 1.3-3.4 1.3h-3.4c-1.8 0-3.4-.9-4.3-2.4l-2.3-3.8c-.4-.7-.2-1.7.5-2.1.7-.4 1.6-.2 2.1.4l1.5 1.8V4c0-.8.7-1.5 1.5-1.5h1.5Z" />
                  </svg>
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[15px] font-bold leading-tight tracking-[-0.02em] text-[#102822] sm:text-[17px]">
                    The Urban Table
                  </p>
                  <p className="mt-0.5 text-[11px] font-medium text-[#52605A] sm:text-[11.5px]">Table 05</p>
                </div>
              </div>
              <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center text-[#132E27]">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="11" cy="11" r="7" />
                  <path d="m20 20-3.6-3.6" />
                </svg>
              </span>
            </div>

            {/* Category filter pills */}
            <div
              className="flex flex-wrap items-center gap-1 px-4 pb-2.5 pt-0.5 sm:flex-nowrap sm:gap-1.5 sm:px-5 sm:pb-3 sm:pt-1"
              role="group"
              aria-label="Filter the demo menu"
            >
              {TABS.map((entry) => {
                const active = tab === entry.id;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setInteracted(true);
                      setTab(entry.id);
                    }}
                    className={
                      active
                        ? 'whitespace-nowrap rounded-full bg-[#123D31] px-2.5 py-1 text-[10.5px] font-semibold text-white transition-colors duration-200 sm:px-3.5 sm:py-1.5 sm:text-[11.5px]'
                        : 'whitespace-nowrap rounded-full bg-[#F1EAE0] px-2.5 py-1 text-[10.5px] font-medium text-[#2A3B36] transition-colors duration-200 hover:bg-[#E7DEC9] sm:px-3 sm:py-1.5 sm:text-[11.5px]'
                    }
                  >
                    {entry.label}
                  </button>
                );
              })}
            </div>

            {/* Dish rows */}
            <ul className="divide-y divide-[#ECE3D6] px-4 pb-3 sm:px-5 sm:pb-4">
              {visible.map((dish) => {
                const inCart = Boolean(cart[dish.id]);
                return (
                  <li
                    key={dish.id}
                    data-menu-dish
                    className="flex items-center gap-3 py-2.5 sm:gap-3.5 sm:py-3.5"
                  >
                    <div className="relative size-[52px] shrink-0 overflow-hidden rounded-[12px] bg-[#EAE0D0] shadow-[0_6px_14px_-8px_rgba(30,20,10,0.45)] sm:size-[64px] sm:rounded-[14px]">
                      <Image
                        src={dish.img}
                        alt=""
                        fill
                        sizes="68px"
                        className="object-cover"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-bold leading-snug tracking-[-0.01em] text-[#112822] sm:text-[14px]">
                        {dish.name}
                      </p>
                      <p className="mt-0.5 text-[12.5px] font-bold text-[#1B3A31] sm:mt-1 sm:text-[13.5px]">
                        ₹<span className="tnum">{dish.price}</span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setInteracted(true);
                        setCart((c) => toggleItem(c, dish.id));
                      }}
                      aria-pressed={inCart}
                      aria-label={
                        inCart
                          ? `Remove ${dish.name} from the sample order`
                          : `Add ${dish.name} to the sample order`
                      }
                      className={
                        inCart
                          ? 'relative grid size-8 shrink-0 place-items-center rounded-full bg-[#FF6B1A] text-[14px] font-bold text-white transition-colors duration-200 after:absolute after:-inset-2 after:content-[""]'
                          : 'relative grid size-8 shrink-0 place-items-center rounded-full bg-[#123D31] text-[17px] leading-none font-medium text-white transition-colors duration-200 hover:bg-[#0C2E24] after:absolute after:-inset-2 after:content-[""]'
                      }
                    >
                      {inCart ? '✓' : '+'}
                    </button>
                  </li>
                );
              })}
            </ul>

            {/* Bottom bar area: stays quiet and airy like the reference until a visitor taps a dish */}
            <div className="relative h-[54px] px-4 pb-3 sm:h-[60px] sm:px-5 sm:pb-4">
              <p className="sr-only">Sample order · tap a dish to begin</p>
              <div
                className={
                  count > 0
                    ? 'flex h-11 items-center justify-between rounded-2xl bg-[#123D31] px-4 text-white opacity-100 transition-[opacity,transform] duration-300 ease-out'
                    : 'pointer-events-none flex h-11 translate-y-2 items-center justify-between rounded-2xl bg-[#123D31] px-4 text-white opacity-0 transition-[opacity,transform] duration-300 ease-out'
                }
              >
                <span className="text-[11.5px] font-medium">
                  {count} {count === 1 ? 'dish' : 'dishes'}
                </span>
                <span className="text-[12.5px] font-bold tnum">
                  ₹{total.toLocaleString('en-IN')}
                </span>
                <span
                  aria-hidden="true"
                  className="rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em]"
                >
                  Review
                </span>
              </div>
              <p aria-live={interacted ? 'polite' : 'off'} className="sr-only">
                {count === 0
                  ? 'No dishes in the sample order'
                  : `${count} ${count === 1 ? 'dish' : 'dishes'} in the sample order`}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

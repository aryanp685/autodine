'use client';

import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';

/**
 * Interactive guest menu preview embedded inside the hero smartphone.
 *
 * Renders the exact menu shown in the hero reference (The Urban Table ·
 * Table 05 · All / Starters / Mains / Desserts · Butter Chicken, Paneer Tikka,
 * Masala Pasta · View Cart (0) →) while letting visitors switch tabs and tap +
 * to build a live sample order directly inside the angled titanium phone bezel.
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

/** Logical width of the cropped hero showcase asset (public/img/hero-table-showcase.webp, 1032x832). */
const SHOWCASE_W = 1032;

/** Logical screen canvas mapped via 2D projective homography into the inner phone glass. */
const SCREEN_W = 276;
const SCREEN_H = 540;

/**
 * Column-major homography coefficients computed from the 4 inner glass corners
 * of the titanium phone in hero-table-showcase.webp (1032x832 space):
 * TL (580.5, 223.5), TR (789.5, 219.5), BR (739.5, 675.5), BL (521.5, 659.5).
 */
const HOMOGRAPHY = {
  h0: 0.6368977,
  h1: -0.1584484,
  h2: 580.5,
  h3: -0.0479526,
  h4: 0.7452018,
  h5: 223.5,
  h6: -0.0001524,
  h7: -0.0000943,
} as const;

function scaledMatrix3d(scale: number): string {
  const { h0, h1, h2, h3, h4, h5, h6, h7 } = HOMOGRAPHY;
  const values = [
    h0 * scale,
    h3 * scale,
    0,
    h6,
    h1 * scale,
    h4 * scale,
    0,
    h7,
    0,
    0,
    1,
    0,
    h2 * scale,
    h5 * scale,
    0,
    1,
  ];
  return `matrix3d(${values.map((v) => v.toFixed(7)).join(', ')})`;
}

function toggleItem(cart: Record<string, number>, id: string) {
  const next = { ...cart };
  if (next[id]) delete next[id];
  else next[id] = 1;
  return next;
}

export function HeroMenuDemo({ embedded = false }: { embedded?: boolean }) {
  const [tab, setTab] = useState<Category>('all');
  const [cart, setCart] = useState<Record<string, number>>({});
  const [interacted, setInteracted] = useState(false);
  const [showSummary, setShowSummary] = useState(false);

  const visible =
    tab === 'all'
      ? FEATURED_DISHES
      : ALL_DISHES.filter((dish) => dish.category === tab);

  const count = Object.values(cart).reduce((sum, qty) => sum + qty, 0);
  const total = ALL_DISHES.reduce((sum, dish) => sum + (cart[dish.id] ?? 0) * dish.price, 0);
  const selectedDishes = ALL_DISHES.filter((dish) => Boolean(cart[dish.id]));

  const screenContent = (
    <div
      className={
        embedded
          ? 'relative flex h-full w-full flex-col overflow-hidden rounded-[31px] bg-[#FAF4EB] text-[#112822] shadow-[inset_0_0_0_1px_rgba(17,40,34,0.06)]'
          : 'relative overflow-hidden rounded-[29px] bg-[#FAF4EB] text-[#112822] sm:rounded-[35px]'
      }
    >
      {/* Top speaker hairline */}
      <span
        aria-hidden="true"
        className="absolute left-1/2 top-[9px] h-[4px] w-12 -translate-x-1/2 rounded-full bg-[#1a1c1b]/16"
      />

      {/* Status bar */}
      <div className="flex items-center justify-between px-5 pb-1 pt-[15px] text-[12px] font-bold tracking-tight text-[#162822]">
        <span className="tnum">9:41</span>
        <span aria-hidden="true" className="flex items-center gap-1.5 text-[#162822]">
          <svg viewBox="0 0 16 11" width="14" height="9.5" fill="currentColor">
            <rect x="0" y="7.5" width="2.6" height="3.5" rx="0.8" />
            <rect x="4" y="5.5" width="2.6" height="5.5" rx="0.8" />
            <rect x="8" y="3" width="2.6" height="8" rx="0.8" />
            <rect x="12" y="0.5" width="2.6" height="10.5" rx="0.8" />
          </svg>
          <svg viewBox="0 0 15 11" width="13" height="9.5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
            <path d="M1.5 3.6a9.5 9.5 0 0 1 12 0" />
            <path d="M4 6.4a5.8 5.8 0 0 1 7 0" />
            <circle cx="7.5" cy="9.2" r="1.15" fill="currentColor" stroke="none" />
          </svg>
          <svg viewBox="0 0 22 11" width="19" height="9.5" fill="none">
            <rect x="0.7" y="1.1" width="18" height="8.8" rx="2.4" stroke="currentColor" strokeWidth="1.25" />
            <rect x="2.4" y="2.8" width="13.5" height="5.4" rx="1.2" fill="currentColor" />
            <rect x="19.6" y="3.7" width="1.7" height="3.6" rx="0.8" fill="currentColor" opacity="0.65" />
          </svg>
        </span>
      </div>

      {/* Restaurant header */}
      <div className="flex items-center justify-between px-4 pb-2.5 pt-3.5">
        <div className="flex min-w-0 items-center gap-2">
          <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center text-[#F06B19]">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
              <path d="M11.6 2.5c.8 0 1.5.7 1.5 1.5v5.6l.5-.1c.8-.2 1.6.2 1.9.9l.4-.1c.8-.2 1.6.3 1.9 1.1.7-.1 1.4.4 1.6 1.2l.4 2.1c.4 2.2-.3 4.5-1.9 6-.9.8-2.1 1.3-3.4 1.3h-3.4c-1.8 0-3.4-.9-4.3-2.4l-2.3-3.8c-.4-.7-.2-1.7.5-2.1.7-.4 1.6-.2 2.1.4l1.5 1.8V4c0-.8.7-1.5 1.5-1.5h1.5Z" />
            </svg>
          </span>
          <div className="min-w-0">
            <p className="m-0 truncate text-[17px] font-bold leading-tight tracking-[-0.02em] text-[#112A22]">
              The Urban Table
            </p>
            <p className="m-0 mt-0.5 text-[11.5px] font-medium text-[#5B6962]">Table 05</p>
          </div>
        </div>
        <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center text-[#243B33]">
          <svg viewBox="0 0 24 24" width="16.5" height="16.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.6-3.6" />
          </svg>
        </span>
      </div>

      {/* Category filter pills */}
      <div
        className="flex items-center justify-between gap-1 px-4 pb-3 pt-1"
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
                setShowSummary(false);
                setTab(entry.id);
              }}
              className={
                active
                  ? 'cursor-pointer whitespace-nowrap rounded-full bg-[#114232] px-3.5 py-1.5 text-[11px] font-semibold text-white transition-colors duration-200'
                  : 'cursor-pointer whitespace-nowrap rounded-full bg-[#EFE9DE] px-2.5 py-1.5 text-[10.5px] font-medium text-[#2A3B35] transition-colors duration-200 hover:bg-[#E5DCCD]'
              }
            >
              {entry.label}
            </button>
          );
        })}
      </div>

      {/* Dish rows */}
      <ul className="m-0 flex-1 list-none divide-y divide-[#EAE1D3] px-4 p-0">
        {visible.map((dish) => {
          const inCart = Boolean(cart[dish.id]);
          return (
            <li
              key={dish.id}
              data-menu-dish
              className="flex items-center gap-3 py-[15px]"
            >
              <div className="relative size-[60px] shrink-0 overflow-hidden rounded-[13px] bg-[#E8DEC8] shadow-[0_6px_14px_-8px_rgba(30,20,10,0.42)]">
                <Image
                  src={dish.img}
                  alt=""
                  fill
                  sizes="64px"
                  className="object-cover"
                />
              </div>
              <div className="min-w-0 flex-1">
                <p className="m-0 truncate text-[14px] font-bold leading-snug tracking-[-0.015em] text-[#112A22]">
                  {dish.name}
                </p>
                <p className="m-0 mt-0.5 text-[13.5px] font-bold text-[#1A3930]">
                  ₹<span className="tnum">{dish.price}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setInteracted(true);
                  setCart((c) => {
                    const next = toggleItem(c, dish.id);
                    if (Object.keys(next).length === 0) setShowSummary(false);
                    return next;
                  });
                }}
                aria-pressed={inCart}
                aria-label={
                  inCart
                    ? `Remove ${dish.name} from the sample order`
                    : `Add ${dish.name} to the sample order`
                }
                className={
                  inCart
                    ? 'relative grid size-[32px] shrink-0 cursor-pointer place-items-center rounded-full bg-[#E87516] text-[14px] font-bold text-white transition-colors duration-200 after:absolute after:-inset-2 after:content-[""]'
                    : 'relative grid size-[32px] shrink-0 cursor-pointer place-items-center rounded-full bg-[#114232] text-[18px] leading-none font-medium text-white transition-colors duration-200 hover:bg-[#0B2E23] after:absolute after:-inset-2 after:content-[""]'
                }
              >
                {inCart ? '✓' : '+'}
              </button>
            </li>
          );
        })}
      </ul>

      {/* Interactive sample summary popover when tapping View Cart with items */}
      {showSummary && count > 0 ? (
        <div className="mx-3.5 mb-2 rounded-2xl border border-[#DFD2BE] bg-white/95 px-3 py-2 text-[11px] shadow-[0_8px_20px_-10px_rgba(17,40,34,0.3)]">
          <div className="flex items-center justify-between font-semibold text-[#112A22]">
            <span>Sample tray · Table 05</span>
            <button
              type="button"
              onClick={() => {
                setCart({});
                setShowSummary(false);
              }}
              className="cursor-pointer text-[10px] font-semibold text-[#E87516] hover:underline"
            >
              Clear
            </button>
          </div>
          <p className="m-0 mt-1 truncate text-[#516059]">
            {selectedDishes.map((d) => d.name).join(', ')}
          </p>
        </div>
      ) : null}

      {/* Bottom View Cart pill — always visible like the reference photo */}
      <div className="px-3.5 pb-4 pt-1">
        <p className="sr-only">Sample order · tap a dish to begin</p>
        <button
          type="button"
          onClick={() => {
            if (count > 0) setShowSummary((s) => !s);
          }}
          className="flex h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[#114232] px-4 text-[14px] font-semibold tracking-[-0.01em] text-white shadow-[0_10px_20px_-10px_rgba(17,66,50,0.6)] transition-colors duration-200 hover:bg-[#0C3125]"
        >
          {count > 0 ? (
            <>
              <span className="tnum">
                View Cart ({count}) · ₹{total.toLocaleString('en-IN')}
              </span>
              <span aria-hidden="true">→</span>
            </>
          ) : (
            <>
              <span className="tnum">View Cart (0)</span>
              <span aria-hidden="true">→</span>
            </>
          )}
        </button>
        <p aria-live={interacted ? 'polite' : 'off'} className="sr-only">
          {count === 0
            ? 'No dishes in the sample order'
            : `${count} ${count === 1 ? 'dish' : 'dishes'} in the sample order`}
        </p>
      </div>
    </div>
  );

  if (embedded) {
    return (
      <div
        className="h-full w-full select-none"
        data-menu-demo
        role="group"
        aria-label="Interactive demo of the guest menu"
      >
        {screenContent}
      </div>
    );
  }

  return (
    <div
      className="relative mx-auto w-full select-none"
      data-menu-demo
      role="group"
      aria-label="Interactive demo of the guest menu"
    >
      <div className="relative rounded-[38px] bg-gradient-to-br from-[#3a3835] via-[#121312] to-[#2c2b29] p-[3px] shadow-[0_40px_85px_-22px_rgba(9,28,22,0.68),0_14px_30px_-14px_rgba(9,28,22,0.45)] sm:rounded-[46px]">
        <div className="rounded-[35px] bg-[#0e0f0e] p-[7px] sm:rounded-[43px] sm:p-[9px]">
          {screenContent}
        </div>
      </div>
    </div>
  );
}

/**
 * Full photographic hero right-side showcase (restaurant bokeh, marble table,
 * potted plant, AutoDine wooden QR stand, floating "Order in Seconds" badge,
 * and titanium phone on its wooden stand) with the live interactive
 * HeroMenuDemo projected onto the phone's inner glass.
 */
export function HeroSceneShowcase({ className = '' }: { className?: string }) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const sync = () => {
      const w = el.clientWidth;
      if (w > 0) setScale(w / SHOWCASE_W);
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const mounted = scale > 0;

  return (
    <div
      ref={stageRef}
      data-hero-visual
      className={`relative aspect-[1032/832] select-none ${className}`}
    >
      <Image
        src="/img/hero-table-showcase.webp"
        alt="AutoDine wooden Scan to Order QR table stand beside a smartphone displaying The Urban Table digital menu in a sunlit restaurant"
        fill
        priority
        sizes="(min-width: 1280px) 860px, (min-width: 1024px) 64vw, 100vw"
        className="pointer-events-none object-contain object-right-bottom"
      />

      {/* Soft interactive screen overlay aligned to the exact 4 glass corners */}
      <div
        className={`absolute left-0 top-0 origin-top-left transition-opacity duration-150 ${
          mounted ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
        style={{
          width: `${SCREEN_W}px`,
          height: `${SCREEN_H}px`,
          transform: mounted ? scaledMatrix3d(scale) : scaledMatrix3d(0.75),
        }}
      >
        <HeroMenuDemo embedded />
      </div>
    </div>
  );
}

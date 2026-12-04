'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { useRouter } from 'next/navigation';
import {
  categories as demoCategories,
  demoPromoBanners,
  items as demoItems,
  restaurant as demoRestaurant,
  type Item,
} from '@/lib/demo-data';
import type {
  DisplayCategory,
  DisplayItem,
  DisplayModifierGroup,
  DisplayRestaurant,
} from '@/lib/db/adapt';
import { DishPhoto } from '@/components/DishPhoto';
import { CategoryIcon } from '@/components/GuestDecor';
import { PromoBannerCarousel } from '@/components/PromoBannerCarousel';
import {
  LANGUAGE_LABELS,
  hasFreshTranslation,
  translatedDescription,
  translatedName,
  type GuestLanguage,
  type TranslationMap,
} from '@/lib/i18n/translations';
import { GuestTabs } from '@/components/GuestTabs';
import { GuestFlow } from '@/components/GuestFlow';
import { MenuIdentity } from '@/components/MenuIdentity';
import { guestBrandStyle } from '@/lib/branding/guest-theme';
import { useCart } from '@/components/CartProvider';
import { priceCart } from '@/lib/cart-pricing';
import { filterDishes } from '@/lib/guest-search';
import { inr } from '@/lib/demo-data';
import { paiseToRupees, rupeesToPaise } from '@/lib/money';
import { VegMark, JainMark, AllergenBadge } from '@/components/ui';
import { CallWaiterButton } from '@/components/CallWaiterButton';

/**
 * Whether this dish has anything to choose.
 *
 * Only real choices count. There used to be hard-coded "Spice level" and
 * "Pair it with" groups here for every dish, and neither reached the kitchen
 * or the bill -- the sheet even admitted, underneath, that they were not
 * charged. A dish with nothing to choose now goes straight into the cart
 * instead of opening a sheet full of controls that do nothing.
 */
const needsChoice = (i: Item) =>
  Boolean((i.variants && i.variants.length) || (i.modifiers && i.modifiers.length));

/**
 * The cheapest way this dish can be had, in rupees.
 *
 * The row used to print the dish's base price after the word "from" -- but a
 * dish with a Half/Full pair is really "from ₹250" when its base says 469 and
 * the Half plate costs 250. "from" is printed whenever the dish has portions
 * to choose between, pointing at the smallest of them.
 */
export const fromPrice = (i: { price: number; variants?: ReadonlyArray<{ price: number }> }) => {
  const choices = (i.variants ?? []).map((v) => v.price);
  return choices.length ? Math.min(i.price, ...choices) : i.price;
};

/** A dish row settles onto the page: fade up, first rows first. */
const rowIn = (index: number) => ({
  initial: { opacity: 0, y: 18 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: '-32px 0px' },
  transition: {
    duration: 0.5,
    // Rows below the fold have already stopped moving by the time the thumb
    // gets there; the stagger is capped so a long menu doesn't queue up.
    delay: Math.min(index * 0.055, 0.35),
    ease: [0.22, 1, 0.36, 1] as const,
  },
});

/**
 * Everything a menu screen shows, already in display units (rupees).
 *
 * Optional on purpose. The locked screens render identically with no data
 * passed -- they fall back to the demo content rather than breaking -- so
 * wiring one screen at a time is safe.
 */
/**
 * The table the guest is sitting at, when we actually know it.
 *
 * Optional, and that is the important part. It is only present when a QR was
 * scanned and its session is still live. When it is absent nothing claims the
 * guest is seated -- the badge is simply not rendered.
 *
 * It used to be a hard-coded string reading "Table 7 · on-site verified",
 * shown to everyone. A guest at table 3 was told they were at table 7, and
 * every order reached the kitchen with no table at all. Declining to guess is
 * not a downgrade from that.
 */
export type MenuScreenTable = {
  label: string;
};

export type MenuScreenData = {
  restaurant: DisplayRestaurant;
  /**
   * Every published menu, for the tab bar.
   *
   * Only present when the database was read. The demo menu has one, so the
   * demo screens show no tabs -- exactly as they did before this existed.
   */
  menus?: { id: string; name: string }[];
  /** The menu `categories` and `items` belong to. */
  menuId?: string;
  menuName?: string;
  categories: DisplayCategory[];
  items: DisplayItem[];
  table?: MenuScreenTable | null;
};

/* ============================================================================
   Editorial Minimal — locked design system customer menu
   ========================================================================== */
export function CustomerMenu({
  data,
  throttleNotice,
  announcement,
  lang: langParam,
  canCallWaiter = false,
}: {
  data?: MenuScreenData;
  /**
   * The owner's announcement — one line, shown above the dishes while the
   * owner has it on. Often the reason for something: an early close, a
   * festival special, a new outlet.
   */
  announcement?: string | null;
  /**
   * Why ordering is paused, when a scan was turned away at the door.
   *
   * The sentence is built server-side (`lib/scan-outcome.ts`) because it is the
   * same sentence the checkout refuses with, and two places writing "scanned
   * too often, try again in a bit" would eventually disagree about what
   * happened.
   */
  throttleNotice?: string | null;
  /**
   * The guest's language pick (`?lang=`). 'en' or absent = the menu as the
   * owner wrote it; `hi`/`mr` swap in approved translations per field, with
   * the original as the standing fallback. Prices, portions, add-ons and the
   * cart never move.
   */
  lang?: string;
  /** Only a database-verified table session may raise a staff call. */
  canCallWaiter?: boolean;
} = {}) {
  const table = data?.table ?? null;
  const cart = useCart();
  const [cat, setCat] = useState('all');
  /** What the guest typed. Empty means no search is running. */
  const [query, setQuery] = useState('');
  /** Motion, off for anyone who asked their system to calm down. */
  const reduce = useReducedMotion();
  const motionOn = !reduce;

  const addToCart = (itemId: string) => {
    cart.add(itemId);
  };

  // Deliberately named to shadow the demo imports, so that not one line of
  // the locked JSX below had to change to accept real data.
  const restaurant = data?.restaurant ?? demoRestaurant;

  /*
   * THE LANGUAGE VIEW.
   *
   * The guest's pick remaps names and descriptions only — a fresh, approved
   * translation is shown per field, the original stands in wherever one is
   * missing or outdated. The arrays below are what the locked JSX renders,
   * so every existing line shows the right language without knowing about
   * translations at all. Priced data (the bar, the cart) reads the ORIGINAL
   * arrays: switching language never changes what is ordered or charged.
   */
  const language: GuestLanguage = langParam === 'gu' || langParam === 'ta' || langParam === 'te' || langParam === 'hi' || langParam === 'mr' ? langParam : 'en';
  const originalCategories = data?.categories ?? demoCategories;
  const originalItems = data?.items ?? demoItems;
  const translationsOf = (row: unknown): TranslationMap | undefined =>
    (row as { translations?: TranslationMap }).translations;
  const categories = originalCategories.map((c) => ({
    ...c,
    name: translatedName(translationsOf(c), language, c.name, ''),
  }));
  const items = originalItems.map((i) => ({
    ...i,
    name: translatedName(translationsOf(i), language, i.name, i.desc),
    desc: translatedDescription(translationsOf(i), language, i.name, i.desc),
  }));
  /** The switcher is offered only when a translation exists to switch to. */
  const hasTranslations =
    language !== 'en' ||
    originalItems.some(
      (i) =>
        hasFreshTranslation(translationsOf(i), 'hi', i.name, i.desc) ||
        hasFreshTranslation(translationsOf(i), 'mr', i.name, i.desc) ||
        hasFreshTranslation(translationsOf(i), 'gu', i.name, i.desc) ||
        hasFreshTranslation(translationsOf(i), 'ta', i.name, i.desc) ||
        hasFreshTranslation(translationsOf(i), 'te', i.name, i.desc)
    ) ||
    originalCategories.some(
      (c) =>
        hasFreshTranslation(translationsOf(c), 'hi', c.name, '') ||
        hasFreshTranslation(translationsOf(c), 'mr', c.name, '') ||
        hasFreshTranslation(translationsOf(c), 'gu', c.name, '') ||
        hasFreshTranslation(translationsOf(c), 'ta', c.name, '') ||
        hasFreshTranslation(translationsOf(c), 'te', c.name, '')
    );
  const langHref = (code: GuestLanguage) => {
    const params = new URLSearchParams();
    if (slug) params.set('s', slug);
    if (menuId) params.set('m', menuId);
    if (code !== 'en') params.set('lang', code);
    const query = params.toString();
    return query ? `/menu?${query}` : '/menu';
  };

  // Priced against this menu for the bar only. It is a running hint, not the
  // amount charged: the order is priced from the database when it is placed.
  const slug = data?.restaurant.slug;
  const menus = data?.menus ?? [];
  const menuId = data?.menuId;
  const menuPrices = originalItems.map((i) => ({
    id: i.id,
    name: i.name,
    pricePaise: rupeesToPaise(i.price),
    isVeg: i.veg,
    isAvailable: i.available,
    // Carried here so the bar counts the extras too. A running total that
    // ignored them would jump by a few hundred rupees at the cart, which
    // reads as a hidden charge rather than as the add-ons the guest picked.
    addons: (i.modifiers ?? []).flatMap((group) =>
      group.options.map((option) => ({
        id: option.id,
        name: option.name,
        pricePaise: rupeesToPaise(option.price),
        groupId: group.id,
        maxSelect: group.max ?? group.options.length,
      })),
    ),
    /**
     * Portions, for the same reason as the add-ons.
     *
     * Without them a line bought as "Full" was priced at the dish's base
     * price on the bar -- so the running total showed less than the cart was
     * about to charge, on the one screen where the guest is deciding whether
     * to trust the number. The cart screen resolves portions from the
     * database; this is the same join against the menu already on the page.
     */
    variants: (i.variants ?? []).map((variant) => ({
      id: variant.id,
      name: variant.name,
      pricePaise: rupeesToPaise(variant.price),
    })),
  }));
  /**
   * What the bar is allowed to say.
   *
   * `cart.count` is everything stored in the browser, and `priceCart` drops
   * dishes that sold out or left the menu -- so the bar could read "3 items ·
   * Rs 120" for a cart holding one dish and two ghosts. Both numbers now come
   * from the priced cart, which is the same list the bill is built from, so the
   * bar and the bill cannot disagree. A stored line that is not priced is
   * named on the cart screen instead, where there is room to explain it.
   */
  const pricedBar = priceCart(cart.lines, menuPrices);
  const barSubtotal = pricedBar.subtotalPaise;
  const barCount = pricedBar.lines.reduce((sum, line) => sum + line.qty, 0);
  const cartHref = slug ? `/menu/cart?s=${encodeURIComponent(slug)}` : '/menu/cart';
  /**
   * Searching looks across the whole menu, not only the course that happens to
   * be selected: a guest who types "kulfi" while looking at Starters is asking
   * a question about the restaurant, not about the course. Every word has to
   * match, so a second word narrows instead of widening.
   */
  const searching = query.trim().length > 0;
  const inCourse = cat === 'all' ? items : items.filter((i) => i.category === cat);
  const list = searching
    ? filterDishes(
        items,
        query,
        Object.fromEntries(categories.map((c) => [c.id, c.name])),
      )
    : inCourse;

  /**
   * How many of this dish are in the cart, for dishes that have nothing to
   * choose. A dish with portions or add-ons is served many ways, so "how many"
   * is a question only the sheet can answer.
   *
   * This is what turns the row's single button into a stepper once something
   * is in the order: adjusting a quantity from the menu is the most common
   * thing a guest does after the first tap, and sending them to the cart to do
   * it is a page load for a minus sign.
   */
  const plainQty = (itemId: string) =>
    cart.lines.find(
      (line) =>
        line.itemId === itemId &&
        !line.variantId &&
        (!line.addonIds || line.addonIds.length === 0),
    )?.qty ?? 0;
  const itemHref = (itemId: string) => {
    const params = new URLSearchParams({ item: itemId });
    if (data?.restaurant.slug) params.set('s', data.restaurant.slug);
    if (language !== 'en') params.set('lang', language);
    // Carried through: the sheet loads its dishes from one menu, and this is
    // that menu. Without it the sheet opens on the default menu and cannot
    // find the dish.
    if (menuId) params.set('m', menuId);
    return `/menu/item?${params.toString()}`;
  };

  /* One decision for the whole flow: the restaurant's published brand theme,
     or the product's own style when it has none (lib/branding/guest-theme.ts). */
  const brand = guestBrandStyle(data?.restaurant);
  /* Live restaurants show ONLY custom banners uploaded by their owner.
     Demo mode (no database / no `data` prop) previews the 4-slide sample set. */
  const promoSlides = data ? (data.restaurant.promoBanners ?? []) : demoPromoBanners;
  const [drawerOpen, setDrawerOpen] = useState(false);

  /* Featured "Our Special Picks" 2-up visual cards on the home All view:
     only available dishes with a real photograph so we never show blank boxes. */
  const photoAvailable = items.filter((i) => i.available && Boolean(i.img));
  const badgedPicks = photoAvailable.filter((i) => Boolean(i.badge));
  const specialPicks = (
    badgedPicks.length >= 2 ? badgedPicks : photoAvailable.length >= 4 ? photoAvailable : []
  ).slice(0, 4);

  const fullListRef = useRef<HTMLDivElement | null>(null);

  return (
    <GuestFlow
      step="menu"
      style={brand.style}
      brandAttrs={brand.attrs}
      venue={restaurant.name}
      logoUrl={data?.restaurant.logoUrl}
      table={table?.label ?? null}
      headerRight={
        <button
          type="button"
          onClick={() => setDrawerOpen((open) => !open)}
          aria-expanded={drawerOpen}
          aria-label={drawerOpen ? 'Close menu drawer' : 'Browse categories'}
          className="grid size-9 place-items-center rounded-full text-gink transition hover:bg-gink-07 active:scale-95"
        >
          {drawerOpen ? (
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M4 7h16M4 12h16M4 17h16" strokeLinecap="round" />
            </svg>
          )}
        </button>
      }
      dock={
        barCount > 0 ? (
          <motion.div
            key="cart-bar"
            className="w-full"
            initial={motionOn ? { y: 20, opacity: 0 } : false}
            animate={motionOn ? { y: 0, opacity: 1 } : undefined}
            transition={{ type: 'spring', stiffness: 360, damping: 30 }}
          >
            <div className="g-card flex w-full items-center gap-3 rounded-[22px] px-3.5 py-2">
              <div className="relative grid size-9 shrink-0 place-items-center text-gink">
                <svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
                  <path d="M3.5 5h2.2l2.4 9.5h8.9L19.6 8H6.8" strokeLinecap="round" strokeLinejoin="round" />
                  <circle cx="9.6" cy="18.3" r="1.4" fill="currentColor" stroke="none" />
                  <circle cx="16.4" cy="18.3" r="1.4" fill="currentColor" stroke="none" />
                </svg>
                <motion.span
                  key={barCount}
                  initial={motionOn ? { scale: 1.3 } : false}
                  animate={motionOn ? { scale: 1 } : undefined}
                  transition={{ type: 'spring', stiffness: 520, damping: 18 }}
                  className="g-accent-bg tnum absolute -top-0.5 -right-0.5 grid h-[17px] min-w-[17px] place-items-center rounded-full px-1 text-[10px] leading-none font-bold"
                >
                  {barCount}
                </motion.span>
              </div>
              <span aria-live="polite" role="status" className="min-w-0 flex-1 truncate text-[14px] text-gink-80">
                <strong className="tnum font-semibold text-gink">{barCount}</strong>{' '}
                item{barCount === 1 ? '' : 's'}
                <span className="mx-1.5 text-gink-46">•</span>
                <strong className="tnum text-[15px] font-bold text-gink">
                  {inr(paiseToRupees(barSubtotal))}
                </strong>
              </span>
              <Link
                href={cartHref}
                className="g-primary inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2.5 text-[13.5px] font-semibold sm:px-5"
              >
                View Cart
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                  <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </Link>
            </div>
          </motion.div>
        ) : null
      }
      tabs={<GuestTabs slug={slug} active="menu" />}
    >
      {drawerOpen ? (
        <div
          className="mx-3.5 mt-1.5 mb-2 rounded-[22px] border border-hair bg-[var(--g-panel-solid)] p-4 shadow-g2"
          role="region"
          aria-label="Quick menu navigation"
        >
          <div className="flex items-center justify-between gap-2 border-b border-hair pb-2.5">
            <div className="min-w-0">
              <p className="g-serif truncate text-[16px] font-bold text-gink">{restaurant.name}</p>
              {restaurant.tagline ? (
                <p className="truncate text-[11.5px] text-gink-46">{restaurant.tagline}</p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="g-quiet rounded-full px-2.5 py-1 text-[11.5px] font-semibold"
            >
              Done
            </button>
          </div>
          <div className="mt-3 flex flex-col gap-1">
            <button
              type="button"
              onClick={() => {
                setCat('all');
                setQuery('');
                setDrawerOpen(false);
              }}
              className="flex items-center justify-between rounded-xl px-2.5 py-2 text-left text-[13.5px] font-medium text-gink transition hover:bg-gink-07"
            >
              <span>All dishes</span>
              <span className="tnum text-[12px] text-gink-46">{items.length}</span>
            </button>
            {categories.map((c) => {
              const count = items.filter((i) => i.category === c.id).length;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setCat(c.id);
                    setQuery('');
                    setDrawerOpen(false);
                    fullListRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                  className="flex items-center justify-between rounded-xl px-2.5 py-2 text-left text-[13.5px] font-medium text-gink transition hover:bg-gink-07"
                >
                  <span className="flex items-center gap-2">
                    <CategoryIcon name={c.name} />
                    {c.name}
                  </span>
                  <span className="tnum text-[12px] text-gink-46">{count}</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {promoSlides.length > 0 ? (
        <>
          <h1 className="sr-only">{restaurant.name}</h1>
          <PromoBannerCarousel
            slides={promoSlides}
            venueName={restaurant.name}
            venueTagline={restaurant.tagline}
            className="px-3.5 pt-2"
          />
        </>
      ) : (
        <MenuIdentity
          name={restaurant.name}
          tagline={restaurant.tagline}
          address={restaurant.address}
          logoUrl={data?.restaurant.logoUrl}
          bannerUrl={data?.restaurant.bannerUrl}
          headerStyle={brand.theme?.layout.header}
          tableLabel={table?.label ?? null}
          animate
        />
      )}

      {(canCallWaiter && table) || (data && hasTranslations) ? (
        <div className="mt-2.5 flex flex-wrap items-center gap-2 px-3.5">
          {canCallWaiter && table ? <CallWaiterButton /> : null}
          {data && hasTranslations ? (
            <nav
              aria-label="Language"
              className="scrollbar-none flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-0.5"
            >
              {(['en', 'hi', 'mr', 'gu', 'ta', 'te'] as GuestLanguage[]).map((code) => (
                <Link
                  key={code}
                  href={langHref(code)}
                  aria-current={language === code ? 'true' : undefined}
                  className={`shrink-0 rounded-full border px-2.5 py-1 text-[12px] transition-colors duration-150 ${
                    language === code
                      ? 'g-accent-soft border-transparent font-semibold'
                      : 'border-hair bg-card text-gink-64 hover:text-gink'
                  }`}
                >
                  {LANGUAGE_LABELS[code]}
                </Link>
              ))}
            </nav>
          ) : null}
        </div>
      ) : null}

      {announcement ? (
        <div
          role="status"
          data-announcement=""
          className="g-card mx-3.5 mt-2.5 flex items-baseline gap-2 rounded-[16px] px-3.5 py-2.5 text-[13px] leading-[1.45] text-gink"
        >
          <span className="g-accent-text shrink-0 text-[10px] font-bold tracking-[0.09em] uppercase">
            Announcement
          </span>
          <span className="min-w-0 flex-1">{announcement}</span>
        </div>
      ) : null}

      {throttleNotice ? (
        <div
          role="status"
          data-throttle-note=""
          className="g-card mx-3.5 mt-2.5 rounded-[16px] px-3.5 py-2.5"
        >
          <p className="text-[10.5px] font-semibold tracking-[0.1em] text-gink-46 uppercase">
            Table check paused
          </p>
          <p className="mt-1 text-[13px] leading-[1.45] text-gink">{throttleNotice}</p>
        </div>
      ) : null}

      {menus.length > 1 && (
        <nav
          aria-label="Menus"
          data-rail=""
          className="scrollbar-none mt-3 flex gap-1.5 overflow-x-auto px-3.5"
        >
          {menus.map((option) => {
            const params = new URLSearchParams({ s: slug ?? '' });
            params.set('m', option.id);
            const current = option.id === menuId;
            return (
              <a
                key={option.id}
                href={`/menu?${params.toString()}`}
                aria-current={current ? 'page' : undefined}
                className="g-chip shrink-0"
                data-chip-on={current ? 'true' : undefined}
              >
                {option.name}
              </a>
            );
          })}
        </nav>
      )}

      {/* Search pill + icon category rail inside one sticky surface */}
      <div className="sticky top-[68px] z-20 mt-3 px-3.5">
        <div
          data-flow-chrome="rail"
          className="rounded-[24px] px-2 pt-2 pb-2"
        >
          <div className="g-field" role="search">
            <svg
              className="shrink-0 text-gink-64"
              viewBox="0 0 24 24"
              width="18"
              height="18"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="6.5" />
              <path d="M16 16l4.2 4.2" strokeLinecap="round" />
            </svg>
            <input
              type="search"
              className="min-w-0 w-full bg-transparent text-[14px] focus:outline-none"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search dishes"
              aria-label="Search dishes"
              autoComplete="off"
            />
            {searching && (
              <button
                type="button"
                className="g-accent-text shrink-0 rounded-full px-1.5 text-[12px] font-semibold"
                onClick={() => setQuery('')}
              >
                Clear
              </button>
            )}
          </div>

          {!searching && (
            <nav
              aria-label="Courses"
              data-rail=""
              className="scrollbar-none mt-2.5 flex gap-2 overflow-x-auto px-0.5 pb-0.5"
            >
              <button
                type="button"
                aria-pressed={cat === 'all'}
                onClick={() => setCat('all')}
                className="g-chip shrink-0"
              >
                <CategoryIcon name="all" active={cat === 'all'} />
                All
              </button>
              {categories.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={cat === c.id}
                  onClick={() => setCat(c.id)}
                  className="g-chip shrink-0"
                >
                  <CategoryIcon name={c.name} active={cat === c.id} />
                  {c.name}
                </button>
              ))}
            </nav>
          )}
        </div>
      </div>

      {/* Our Special Picks — lush 2-up photo highlight cards matching reference */}
      {!searching && cat === 'all' && specialPicks.length >= 2 ? (
        <section aria-label="Our Special Picks" className="px-3.5 pt-5">
          <div className="mb-3 flex items-end justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <span
                aria-hidden="true"
                className="mt-1 h-8 w-[3px] shrink-0 rounded-full"
                style={{ backgroundColor: 'var(--brand-primary, var(--g-cta))' }}
              />
              <div className="min-w-0">
                <h2 className="g-serif truncate text-[21px] leading-tight font-bold tracking-[-0.02em] text-gink">
                  Our Special Picks
                </h2>
                <p className="mt-0.5 truncate text-[12px] text-gink-64">
                  Chef&rsquo;s recommendations for you
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                fullListRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              }
              className="g-accent-text inline-flex shrink-0 items-center gap-1 pb-0.5 text-[12.5px] font-semibold"
            >
              View All
              <span aria-hidden="true">→</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {specialPicks.slice(0, 2).map((pick, idx) => {
              const customizable = needsChoice(pick);
              const qtyInCart = plainQty(pick.id);
              const tagLabel = pick.badge || (idx === 0 ? "Chef's Choice" : 'Most Loved');
              return (
                <article
                  key={`pick-${pick.id}`}
                  className="group relative h-[168px] overflow-hidden rounded-[20px] bg-[#1b2019] shadow-g1 ring-1 ring-black/10 sm:h-[196px]"
                >
                  <Image
                    src={pick.img!}
                    alt={pick.name}
                    fill
                    sizes="(max-width: 760px) 50vw, 340px"
                    className="object-cover transition-transform duration-500 ease-out group-hover:scale-[1.06]"
                  />
                  <div
                    aria-hidden="true"
                    className="absolute inset-0"
                    style={{
                      background:
                        'linear-gradient(125deg, rgba(16, 20, 15, 0.88) 0%, rgba(16, 20, 15, 0.45) 56%, rgba(16, 20, 15, 0.12) 100%)',
                    }}
                  />
                  <div
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-20"
                    style={{
                      background:
                        'linear-gradient(0deg, rgba(12, 14, 11, 0.82) 0%, rgba(12, 14, 11, 0) 100%)',
                    }}
                  />

                  <span
                    className="absolute top-2.5 left-2.5 inline-flex max-w-[calc(100%-20px)] items-center gap-1 truncate rounded-full px-2.5 py-0.5 text-[10px] font-bold shadow-xs"
                    style={{
                      backgroundColor: 'var(--g-gold)',
                      color: 'var(--g-gold-ink)',
                    }}
                  >
                    <span aria-hidden="true">{idx === 0 ? '★' : '♥'}</span>
                    <span className="truncate">{tagLabel}</span>
                  </span>

                  <div className="absolute inset-x-3 bottom-3 flex items-end justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <h3 className="line-clamp-2 text-[14.5px] leading-tight font-bold text-white sm:text-[16px]">
                        {customizable ? (
                          <Link href={itemHref(pick.id)} className="hover:underline underline-offset-2">
                            {pick.name}
                          </Link>
                        ) : (
                          pick.name
                        )}
                      </h3>
                      <p className="tnum mt-1.5 text-[16px] leading-none font-bold text-white sm:text-[18px]">
                        {inr(fromPrice(pick))}
                      </p>
                    </div>

                    {customizable ? (
                      <Link
                        href={itemHref(pick.id)}
                        aria-label={`Quick customize ${pick.name}`}
                        className="grid size-9 shrink-0 place-items-center rounded-full bg-white text-[20px] leading-none font-semibold text-gink shadow-md transition active:scale-90"
                      >
                        +
                      </Link>
                    ) : qtyInCart > 0 ? (
                      <div className="flex shrink-0 items-center gap-1 rounded-full bg-white px-1.5 py-1 text-gink shadow-md">
                        <button
                          type="button"
                          onClick={() => cart.setQty(pick.id, qtyInCart - 1)}
                          aria-label={`Quick decrease ${pick.name}`}
                          className="grid size-6 place-items-center rounded-full text-[15px] font-bold hover:bg-black/5"
                        >
                          −
                        </button>
                        <span className="tnum min-w-3.5 text-center text-[12px] font-bold">
                          {qtyInCart}
                        </span>
                        <button
                          type="button"
                          onClick={() => addToCart(pick.id)}
                          aria-label={`Quick increase ${pick.name}`}
                          className="grid size-6 place-items-center rounded-full text-[15px] font-bold hover:bg-black/5"
                        >
                          +
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => addToCart(pick.id)}
                        aria-label={`Quick add ${pick.name}`}
                        className="grid size-9 shrink-0 place-items-center rounded-full bg-white text-[20px] leading-none font-semibold text-gink shadow-md transition hover:scale-105 active:scale-90"
                      >
                        +
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      ) : null}

      <div ref={fullListRef} className="scroll-mt-36 px-3.5 pt-5 pb-8">
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <span
              aria-hidden="true"
              className="h-4 w-[3px] shrink-0 rounded-full"
              style={{ backgroundColor: 'var(--brand-primary, var(--g-cta))' }}
            />
            <h2 className="g-serif truncate text-[19px] font-bold tracking-[-0.015em] text-gink">
              {searching
                ? `Results for “${query.trim()}”`
                : categories.find((c) => c.id === cat)?.name ?? 'Full Menu'}
            </h2>
          </div>
          <span className="tnum shrink-0 text-[12px] font-medium text-gink-46">
            {list.length} {list.length === 1 ? 'dish' : 'dishes'}
          </span>
        </div>

        {list.length === 0 &&
          (searching ? (
            <div className="g-card px-4 py-7 text-center">
              <p className="text-[14px] text-gink-64">No dishes match “{query.trim()}”.</p>
              <button
                type="button"
                className="g-outline-cta mt-3 rounded-full px-4 py-1.5 text-[12.5px] font-semibold"
                onClick={() => setQuery('')}
              >
                Clear search
              </button>
            </div>
          ) : (
            <p className="g-card px-4 py-7 text-center text-[14px] text-gink-64">
              No dishes available here right now.
            </p>
          ))}

        <div className="flex flex-col gap-3">
          {list.map((i, index) => {
            const customizable = i.available && needsChoice(i);
            const qtyInCart = plainQty(i.id);
            const hasMetaRow =
              i.veg !== null || Boolean(i.jain) || Boolean(i.allergens?.length) || Boolean(i.badge && i.available);

            return (
              <motion.article
                key={i.id}
                {...(motionOn ? rowIn(index) : {})}
                className={[
                  'group g-card g-card--tappable flex items-center gap-3.5 p-3',
                  i.available ? '' : 'opacity-60',
                ].join(' ')}
              >
                <div className="flex min-w-0 flex-1 flex-col">
                  {hasMetaRow ? (
                    <div className="mb-1 flex flex-wrap items-center gap-1.5">
                      <VegMark veg={i.veg} />
                      <JainMark jain={i.jain} />
                      <AllergenBadge allergens={i.allergens} />
                      {i.badge && i.available ? (
                        <span className="g-badge shrink-0 px-2 py-0.5 text-[10px]">{i.badge}</span>
                      ) : null}
                    </div>
                  ) : null}

                  <h3
                    className={[
                      'text-[15.5px] leading-snug font-bold tracking-[-0.01em] text-gink',
                      i.available ? '' : 'line-through decoration-gink-28',
                    ].join(' ')}
                  >
                    {customizable ? (
                      <Link href={itemHref(i.id)} className="hover:underline underline-offset-2">
                        {i.name}
                      </Link>
                    ) : (
                      i.name
                    )}
                  </h3>

                  {i.desc ? (
                    <p className="mt-0.5 line-clamp-2 text-[12.5px] leading-[1.42] text-gink-64">{i.desc}</p>
                  ) : null}

                  <div className="mt-2 flex items-baseline gap-1.5">
                    {(i.variants ?? []).length > 0 && (
                      <span className="text-[10.5px] font-medium tracking-[0.04em] text-gink-46 uppercase">
                        from
                      </span>
                    )}
                    <span className="g-forest-text tnum text-[15.5px] font-bold">{inr(fromPrice(i))}</span>
                  </div>
                </div>

                <div className="flex w-[96px] shrink-0 flex-col items-stretch gap-1.5">
                  <div className="overflow-hidden rounded-[16px]">
                    {customizable ? (
                      <Link href={itemHref(i.id)} aria-label={`Customize ${i.name}`} className="block">
                        <DishPhoto
                          src={i.img}
                          name={i.name}
                          size={96}
                          priority={index === 0}
                          className="w-full transition-transform duration-500 ease-out group-hover:scale-[1.06]"
                        />
                      </Link>
                    ) : (
                      <DishPhoto
                        src={i.img}
                        name={i.name}
                        size={96}
                        priority={index === 0}
                        className="w-full transition-transform duration-500 ease-out group-hover:scale-[1.06]"
                      />
                    )}
                  </div>

                  {i.available ? (
                    needsChoice(i) ? (
                      <Link
                        href={itemHref(i.id)}
                        className="g-primary inline-flex items-center justify-center rounded-full px-3 py-1.5 text-[12px] font-semibold transition-transform duration-150 active:scale-[0.94]"
                      >
                        Choose
                      </Link>
                    ) : qtyInCart > 0 ? (
                      <div className="flex items-center justify-between rounded-full border border-hair-strong bg-[var(--g-panel-solid)] px-1 shadow-xs">
                        <button
                          type="button"
                          onClick={() => cart.setQty(i.id, qtyInCart - 1)}
                          aria-label={`One fewer ${i.name}`}
                          className="relative grid size-7 place-items-center rounded-full before:absolute before:-inset-2 before:rounded-full before:content-[''] text-[15px] font-semibold text-gink transition hover:bg-gink-07 active:scale-[0.92]"
                        >
                          −
                        </button>
                        <span
                          className="tnum min-w-4 text-center text-[13px] font-bold text-gink"
                          aria-live="polite"
                        >
                          {qtyInCart}
                        </span>
                        <button
                          type="button"
                          onClick={() => addToCart(i.id)}
                          aria-label={`One more ${i.name}`}
                          className="relative grid size-7 place-items-center rounded-full before:absolute before:-inset-2 before:rounded-full before:content-[''] text-[15px] font-semibold text-gink transition hover:bg-gink-07 active:scale-[0.92]"
                        >
                          +
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => addToCart(i.id)}
                        aria-label={`Add ${i.name}`}
                        className="g-primary inline-flex items-center justify-center rounded-full px-3 py-1.5 text-[12px] font-semibold transition-transform duration-150 active:scale-[0.94]"
                      >
                        Add
                      </button>
                    )
                  ) : (
                    <span className="py-1 text-center text-[10.5px] font-semibold tracking-[0.04em] text-gink-46 uppercase">
                      Sold out
                    </span>
                  )}
                </div>
              </motion.article>
            );
          })}
        </div>
      </div>
    </GuestFlow>
  );
}

/**
 * The starting picks for a dish's add-on groups.
 *
 * Exported so the rule can be tested without rendering the sheet: this is the
 * difference between an add-on being offered and an add-on being charged.
 */
export function initialPicks(
  groups: ReadonlyArray<{
    id: string;
    type: 'single' | 'multi';
    required?: boolean;
    options: ReadonlyArray<{ id: string; price: number }>;
  }>,
): Record<string, string[]> {
  const initial: Record<string, string[]> = {};
  for (const group of groups) {
    if (!group.required || group.type !== 'single') {
      initial[group.id] = [];
      continue;
    }
    const free = group.options.find((option) => !option.price);
    initial[group.id] = free ? [free.id] : [];
  }
  return initial;
}

/* Option A — item customization: centred sheet, hairlines, no chrome */
export function ItemSheet({
  data,
  itemId,
  lang: langParam,
}: {
  data?: MenuScreenData & { itemId?: string };
  itemId?: string;
  /** The guest's language pick (`?lang=`). Same fallback rules as the menu. */
  lang?: string;
  /** Only a database-verified table session may raise a staff call. */
  canCallWaiter?: boolean;
} = {}) {
  const brand = guestBrandStyle(data?.restaurant);
  const table = data?.table ?? null;
  const allItems = data?.items ?? demoItems;
  const restaurant = data?.restaurant ?? demoRestaurant;
  const requestedItemId = data?.itemId ?? itemId;

  // This sheet customises a dish, so it needs one that has portions to choose
  // between.
  //
  // Order matters, and getting it wrong is a visible regression: with no real
  // data the sheet must keep showing Butter Chicken, because that is what the
  // locked design has always shown here. Preferring "first item with variants"
  // unconditionally made it show Paneer Tikka instead.
  //
  // The original also did item.variants![0] unconditionally. That holds for
  // the demo data, where the chosen dish always has portions, but against a
  // real menu it throws the moment the item has none -- which is most of them.
  const requestedItem = requestedItemId
    ? allItems.find((i) => i.id === requestedItemId)
    : undefined;

  /**
   * The dish the link asked for does not exist.
   *
   * This used to fall through to the first dish on the menu, so a stale link
   * -- an old order, a screenshot, a menu edited since -- quietly opened
   * somebody else's dish and let the guest add and pay for it. Saying the dish
   * is gone, with a way back, is the only honest answer.
   */
  const missing = Boolean(requestedItemId) && !requestedItem;

  const baseItem =
    requestedItem ??
    // Real menu, no id requested: show the menu's own first customisable dish.
    (data ? allItems.find((i) => i.variants && i.variants.length > 0) ?? allItems[0] : undefined) ??
    demoItems.find((i) => i.id === 'it-butter-chicken')!;

  /** The language view: name and description may swap, nothing else does. */
  const language: GuestLanguage = langParam === 'gu' || langParam === 'ta' || langParam === 'te' || langParam === 'hi' || langParam === 'mr' ? langParam : 'en';
  const baseTranslations = (baseItem as { translations?: TranslationMap }).translations;
  const item = {
    ...baseItem,
    name: translatedName(baseTranslations, language, baseItem.name, baseItem.desc),
    desc: translatedDescription(baseTranslations, language, baseItem.name, baseItem.desc),
  };

  const variants = item.variants ?? [];
  const groups: DisplayModifierGroup[] = item.modifiers ?? [];

  const [variant, setVariant] = useState(variants[0]?.id ?? '');
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);
  const cart = useCart();
  const router = useRouter();
  const reduce = useReducedMotion();
  const motionOn = !reduce;

  /**
   * The timer that takes the guest back to the menu after adding.
   *
   * Held in a ref so it can be cancelled: a guest who taps Back or closes the
   * sheet inside those 700ms was being pushed to the menu anyway, from a page
   * they had already left.
   */
  const returnTimer = useRef<number | null>(null);
  useEffect(() => () => {
    if (returnTimer.current !== null) window.clearTimeout(returnTimer.current);
  }, []);

  /**
   * Where closing the sheet goes.
   *
   * This used to be a bare "/menu", which threw away the restaurant and the
   * menu it came from -- against a configured database a bare /menu is not
   * the menu at all, it is "Open this menu from your table". So customising a
   * dish and then closing the sheet was a dead end, in production only.
   */
  const backHref = (() => {
    const params = new URLSearchParams();
    if (data?.restaurant.slug) params.set('s', data.restaurant.slug);
    if (data?.menuId) params.set('m', data.menuId);
    const query = params.toString();
    return query ? `/menu?${query}` : '/menu';
  })();

  /* The sheet is the last thing on the page, so Escape has to work or a
     keyboard user is stuck on a dish they did not mean to open. */
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') router.push(backHref);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [router, backHref]);

  /**
   * What has been picked in each add-on group, by option id.
   *
   * A required single-choice group starts with a FREE option already picked --
   * never the first one, which may be the expensive one. Pre-selecting by
   * position charged guests for an add-on they never chose: a "Size" group
   * listing Large first quietly added Rs 60 to a plate, and the only way to
   * discover it was to read the total and remember that it used to be lower.
   *
   * If every option in a required group costs money, nothing is picked and the
   * Add button asks for a choice. That is one tap more than an opinionated
   * default and it is the only version that cannot take money nobody agreed to.
   */
  const [picks, setPicks] = useState<Record<string, string[]>>(() =>
    initialPicks(groups),
  );

  const toggle = (group: DisplayModifierGroup, optionId: string) => {
    setPicks((current) => {
      const chosen = current[group.id] ?? [];

      if (group.type === 'single') return { ...current, [group.id]: [optionId] };

      if (chosen.includes(optionId)) {
        return { ...current, [group.id]: chosen.filter((id) => id !== optionId) };
      }

      // The owner's limit, applied at the moment of the click rather than on
      // the bill. Beyond it nothing happens, and the chips that would exceed
      // it are disabled, so the rule is visible before it is hit.
      const max = group.max ?? group.options.length;
      if (chosen.length >= max) return current;

      return { ...current, [group.id]: [...chosen, optionId] };
    });
  };

  const chosenAddonIds = groups.flatMap((group) => picks[group.id] ?? []);

  /**
   * Required groups the guest has not answered.
   *
   * The button waits for these rather than adding a plate the restaurant said
   * must be configured -- and, since the only groups we pre-select are the free
   * ones, anything left here is a real decision the guest has to make.
   */
  const unmet = groups.filter(
    (group) => group.required && (picks[group.id] ?? []).length === 0,
  );

  /**
   * What the add-ons add to ONE plate.
   *
   * Priced here from the menu's own numbers so the button and the bill agree
   * before the guest commits. The amount actually charged is still read from
   * the database when the order is written -- this is a preview, and the ids
   * are all that leave the browser.
   */
  const addonRupees = groups.reduce(
    (sum, group) =>
      sum +
      (picks[group.id] ?? []).reduce(
        (inner, id) => inner + (group.options.find((o) => o.id === id)?.price ?? 0),
        0,
      ),
    0,
  );

  /**
   * The portion being bought, and what the plate costs with its add-ons.
   *
   * A dish with no portions has no variant and is priced at its menu price.
   * A dish with portions is priced at the selected one -- which is the whole
   * point of asking. The button and the bill have to agree.
   */
  const chosenVariant = variants.find((v) => v.id === variant);
  const chosenUnitPrice = (chosenVariant?.price ?? item.price) + addonRupees;

  /**
   * How many more of this exact line the cart can hold.
   *
   * The sheet used to increment without a ceiling while the cart silently
   * stopped at 99, so the button could promise "Add to order · ₹12,400" for a
   * hundred plates and the cart would hold ninety-nine. The limit is shared
   * with lib/cart-storage.ts, and the button now says what will actually be
   * added.
   */
  const existingQty =
    cart.lines.find(
      (line) =>
        line.itemId === item.id &&
        (line.variantId ?? '') === (variant ?? '') &&
        [...(line.addonIds ?? [])].sort().join(',') === [...chosenAddonIds].sort().join(','),
    )?.qty ?? 0;
  const room = Math.max(0, 99 - existingQty);
  const addQty = Math.min(qty, room);
  const atCeiling = room === 0;

  if (missing) {
    return (
      <div
        data-flow-root=""
        style={brand.style}
        {...brand.attrs}
        className="mx-auto min-h-dvh w-full max-w-[560px] px-5 py-16 text-gink"
      >
        <p className="text-[11px] font-semibold tracking-[0.12em] text-gink-46 uppercase">Not on the menu</p>
        <h1 className="mt-2 text-[28px] leading-tight font-semibold tracking-[-0.025em]">
          That dish is not on the menu
        </h1>
        <p className="mt-3 text-[14.5px] leading-[1.55] text-gink-64">
          The link may be from an older menu, or the restaurant has taken the dish off today.
          Nothing has been added to your order.
        </p>
        <Link
          href={backHref}
          className="g-primary mt-6 inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-[13px] font-semibold"
        >
          Back to the menu
        </Link>
      </div>
    );
  }

  return (
    <div data-flow-root="" style={brand.style} {...brand.attrs} className="min-h-dvh text-gink">
      {/* The menu itself, still there behind the sheet. It is dimmed and made
          inert rather than removed: a guest who closes the sheet lands back on
          the dish they were reading, at the scroll position they left. */}
      <div className="pointer-events-none opacity-30 blur-[1.5px] select-none" aria-hidden="true">
        <header className="px-5 pt-6">
          <p className="text-[10.5px] font-semibold tracking-[0.12em] text-gink-46 uppercase">The menu</p>
          <h1 className="mt-1 truncate text-[24px] font-semibold tracking-[-0.02em]">{restaurant.name}</h1>
          <div className="mt-0.5 truncate text-[12px] text-gink-46">{restaurant.tagline}</div>
          {table ? (
            <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-2.5 py-1 text-[10.5px] font-semibold tracking-[0.07em] text-[var(--p-accent)] uppercase">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-[var(--p-accent)]" />
              {table.label}
            </div>
          ) : null}
        </header>

        <div className="mt-4 flex flex-col gap-2 px-4">
          {allItems.slice(0, 4).map((i) => (
            <article key={i.id} className="flex gap-3 rounded-2xl border border-hair bg-card p-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <VegMark veg={i.veg} />
                  <h2 className="truncate text-[15px] font-semibold">{i.name}</h2>
                </div>
                <p className="mt-1 line-clamp-2 text-[13px] text-gink-64">{i.desc}</p>
                <div className="tnum mt-1 text-[13.5px] font-semibold">{inr(i.price)}</div>
              </div>
              <DishPhoto src={i.img} name={i.name} size={84} className="size-[84px]" />
            </article>
          ))}
        </div>
      </div>

      {/* Two ways out that are not the small ×: the scrim, and Escape. The
          scrim is a link, not a div with a handler, so it works before any
          JavaScript has run and reads to a keyboard as what it is. It fades in
          behind the rising sheet -- the dimming is the transition, not a jump. */}
      <motion.div
        className="fixed inset-0 z-30"
        initial={motionOn ? { opacity: 0 } : false}
        animate={motionOn ? { opacity: 1 } : undefined}
        transition={{ duration: 0.28 }}
      >
        <Link
          href={backHref}
          data-sheet-scrim=""
          aria-label="Close"
          tabIndex={-1}
          className="block h-full w-full"
        />
      </motion.div>

      <div className="fixed inset-x-0 bottom-0 z-40 mx-auto w-full max-w-[560px]">
        <motion.div
          initial={motionOn ? { y: '100%' } : false}
          animate={motionOn ? { y: 0 } : undefined}
          transition={{ type: 'spring', stiffness: 320, damping: 34 }}
          className="max-h-[86dvh] overflow-y-auto rounded-t-[26px] border border-white/70 shadow-g2" style={{ backgroundColor: 'var(--g-panel-solid)', paddingBottom: 'calc(14px + env(safe-area-inset-bottom))' }}
          role="dialog"
          aria-modal="true"
          aria-label={item.name}
        >
          {item.img ? (
            <div className="relative h-[180px] w-full overflow-hidden bg-gink-12">
              <Image
                src={item.img}
                alt={item.name}
                fill
                priority
                sizes="(max-width: 560px) 100vw, 560px"
                className="object-cover"
              />
              <div
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-16 bg-linear-to-b from-[rgb(12_11_9/0.4)] to-transparent"
              />
              <div className="absolute inset-x-0 top-2.5 flex items-center justify-center">
                <span aria-hidden="true" className="h-1 w-9 rounded-full bg-white/80" />
              </div>
              <Link
                href={backHref}
                aria-label="Close"
                className="absolute top-3 right-3 grid size-9 place-items-center rounded-full bg-[rgb(12_11_9/0.55)] text-[18px] text-white backdrop-blur-xs transition hover:bg-[rgb(12_11_9/0.72)]"
              >
                ×
              </Link>
            </div>
          ) : (
            <div className="sticky top-0 z-10 flex justify-center pt-2.5 pb-1" style={{ backgroundColor: 'var(--g-panel-solid)' }}>
              <span aria-hidden="true" className="h-1 w-9 rounded-full bg-gink-28" />
            </div>
          )}

          <div className={item.img ? 'px-5 pt-4' : 'px-5 pt-2'}>
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                  <VegMark veg={item.veg} />
                  <JainMark jain={item.jain} />
                  <AllergenBadge allergens={item.allergens} />
                </div>
                <h2 className="text-[22px] leading-tight font-semibold tracking-[-0.02em] text-gink">{item.name}</h2>
                <p className="tnum mt-1 text-[15px] font-semibold text-gink">
                  {inr(chosenVariant?.price ?? item.price)}
                </p>
              </div>
              {!item.img ? (
                <Link
                  href={backHref}
                  aria-label="Close"
                  className="g-quiet -mr-1.5 grid size-9 shrink-0 place-items-center rounded-full text-[18px]"
                >
                  ×
                </Link>
              ) : null}
            </div>

            {item.desc ? (
              <p className="mt-2 text-[13.5px] leading-[1.5] text-gink-64">{item.desc}</p>
            ) : null}

            {variants.length > 0 && (
              <section className="mt-5">
                <h3 className="text-[11px] font-semibold tracking-[0.1em] text-gink-46 uppercase">Portion</h3>
                <div className="mt-2 flex flex-col gap-1.5">
                  {variants.map((v) => {
                    const on = variant === v.id;
                    return (
                      <label
                        key={v.id}
                        data-choice={on ? 'on' : 'off'}
                        className="g-choice flex cursor-pointer items-center gap-3 px-3.5 py-3"
                      >
                        <input
                          type="radio"
                          name="variant"
                          checked={on}
                          onChange={() => setVariant(v.id)}
                          className="sr-only"
                        />
                        <span
                          aria-hidden="true"
                          className={[
                            'grid size-4 shrink-0 place-items-center rounded-full border',
                            on ? 'border-[var(--p-accent)]' : 'border-gink-28',
                          ].join(' ')}
                        >
                          <ChoiceDot on={on} motionOn={motionOn} />
                        </span>
                        <span className="flex-1 text-[14px] font-medium">{v.name}</span>
                        <span className="tnum text-[14px] font-semibold">{inr(v.price)}</span>
                      </label>
                    );
                  })}
                </div>
              </section>
            )}

            {/* The dish's own add-ons, defined by the restaurant. Every price
                shown here is one the till will charge: place_public_order reads
                item_addons for the amount. */}
            {groups.map((group) => {
              const chosen = picks[group.id] ?? [];
              const max = group.max ?? group.options.length;
              const atMax = group.type === 'multi' && chosen.length >= max;

              return (
                <section key={group.id} className="mt-5">
                  <h3 className="flex flex-wrap items-baseline gap-1.5 text-[11px] font-semibold tracking-[0.1em] text-gink-46 uppercase">
                    <span className="text-gink-64">{group.name}</span>
                    {group.required ? <span className="text-[var(--p-accent)]">· required</span> : null}
                    {group.type === 'multi' ? <span className="normal-case">· pick up to {max}</span> : null}
                  </h3>

                  {group.type === 'single' ? (
                    <div className="mt-2 flex flex-col gap-1.5">
                      {group.options.map((option) => {
                        const on = chosen.includes(option.id);
                        return (
                          <label
                            key={option.id}
                            data-choice={on ? 'on' : 'off'}
                            className="g-choice flex cursor-pointer items-center gap-3 px-3.5 py-3"
                          >
                            <input
                              type="radio"
                              name={`addon-${group.id}`}
                              checked={on}
                              onChange={() => toggle(group, option.id)}
                              className="sr-only"
                            />
                            <span
                              aria-hidden="true"
                              className={[
                                'grid size-4 shrink-0 place-items-center rounded-full border',
                                on ? 'border-[var(--p-accent)]' : 'border-gink-28',
                              ].join(' ')}
                            >
                              <ChoiceDot on={on} motionOn={motionOn} />
                            </span>
                            <span className="flex-1 text-[14px] font-medium">{option.name}</span>
                            <span className="tnum text-[13.5px] text-gink-64">
                              {option.price ? `+ ${inr(option.price)}` : '—'}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {group.options.map((option) => {
                        const on = chosen.includes(option.id);
                        return (
                          <button
                            key={option.id}
                            type="button"
                            aria-pressed={on}
                            disabled={!on && atMax}
                            onClick={() => toggle(group, option.id)}
                            className="g-chip transition-transform duration-150 active:scale-[0.94] disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            {option.name}
                            {option.price ? ` + ${inr(option.price)}` : ''}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            })}
          </div>

          {/* The action is part of the sheet, pinned to the bottom of it: a
              guest choosing an add-on at the top of a long sheet must still see
              what the plate costs before they commit. */}
          <div data-flow-chrome="sheet-foot" className="sticky bottom-0 mt-5 rounded-t-[20px] border-b-0 px-5 pt-3 pb-1">
            <div className="flex items-center gap-3">
              <div className="g-quiet flex shrink-0 items-center rounded-full">
                <button
                  type="button"
                  onClick={() => setQty(Math.max(1, qty - 1))}
                  aria-label="Decrease"
                  disabled={addQty <= 1 || atCeiling}
                  className="grid size-9 place-items-center rounded-full text-[16px] text-gink-80 transition hover:bg-gink-07 disabled:opacity-30"
                >
                  −
                </button>
                {/* The number that will be added, which is what the guest is
                    deciding. It used to print max(1, addQty), so at the 99
                    ceiling -- where nothing can be added -- the sheet still
                    read "1", next to a price for one plate and a dead button. */}
                <motion.span
                  key={addQty}
                  className="tnum inline-block min-w-6 text-center text-[14px] font-semibold"
                  initial={motionOn ? { scale: 1.3, y: -3 } : false}
                  animate={motionOn ? { scale: 1, y: 0 } : undefined}
                  transition={{ type: 'spring', stiffness: 520, damping: 20 }}
                >
                  {addQty}
                </motion.span>
                <button
                  type="button"
                  onClick={() => setQty(Math.min(room, qty + 1))}
                  aria-label="Increase"
                  disabled={qty >= room || atCeiling}
                  className="grid size-9 place-items-center rounded-full text-[16px] text-gink-80 transition hover:bg-gink-07 disabled:opacity-30"
                >
                  +
                </button>
              </div>

              <button
                type="button"
                aria-live="polite"
                disabled={atCeiling || unmet.length > 0}
                onClick={() => {
                  // The dish, how many, which portion, and which add-ons. All
                  // ids: the server prices every one of them from the database,
                  // so what is sent can never be what is charged.
                  cart.add(item.id, addQty, chosenVariant?.id, chosenAddonIds);

                  // Confirm, then leave. Adding used to change a number on a bar
                  // behind an overlay and nothing else, so the obvious next move
                  // was to hunt for the close button -- which was broken. The
                  // button says what happened for a moment, then the guest is
                  // back on the menu, where the next dish is.
                  setAdded(true);
                  returnTimer.current = window.setTimeout(() => router.push(backHref), 700);
                }}
                className={[
                  'flex-1 rounded-full px-4 py-3 text-[13.5px] font-semibold transition active:scale-[0.99]',
                  added ? 'g-primary g-primary--done' : 'g-primary',
                  'disabled:opacity-50',
                ].join(' ')}
              >
                {added ? (
                  /* The one word that has to land: the tap is confirmed before
                     the sheet leaves, with a small settle rather than a bounce. */
                  <motion.span
                    className="inline-block"
                    initial={motionOn ? { scale: 0.86, opacity: 0 } : false}
                    animate={motionOn ? { scale: 1, opacity: 1 } : undefined}
                    transition={{ type: 'spring', stiffness: 480, damping: 22 }}
                  >
                    Added to your order ✓
                  </motion.span>
                ) : unmet.length > 0 ? (
                  `Choose ${unmet[0].name.toLowerCase()}`
                ) : atCeiling ? (
                  'You already have 99 — change it in the cart'
                ) : (
                  <>
                    {/* Both are rupees already: item.price and variant.price
                        come from DisplayItem, which is in display units.
                        Passing them through paiseToRupees divided an
                        already-rupees number by a hundred, so a Rs 250 plate
                        showed as Rs 3. */}
                    Add to order · {inr(chosenUnitPrice * addQty)}
                  </>
                )}
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  );
}

/**
 * The filled centre of a chosen radio.
 *
 * Pops when the choice lands: the one moment in the sheet where the guest has
 * made a decision, and it should feel like one. Mount animation only -- the
 * dot disappears by unmounting, which is instant and unremarkable.
 */
function ChoiceDot({ on, motionOn }: { on: boolean; motionOn: boolean }) {
  if (!on) return null;
  return (
    <motion.span
      className="size-2 rounded-full bg-[var(--p-accent)]"
      initial={motionOn ? { scale: 0.35, opacity: 0 } : false}
      animate={motionOn ? { scale: 1, opacity: 1 } : undefined}
      transition={{ type: 'spring', stiffness: 620, damping: 22 }}
    />
  );
}

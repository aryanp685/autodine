'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { useRailStagger } from './owner/useRailStagger';
import type { ReactNode } from 'react';
import { OutletSwitcher } from '@/components/OutletSwitcher';
import { ShellSearch } from '@/components/ShellSearch';
import { BrandLockup } from '@/components/BrandMark';
import {
  DASHBOARD_LINKS,
  groupsForRole,
  sectionForPathname,
  type DashboardSection,
} from '@/components/shell-links';
import type { OutletBar } from '@/lib/outlets';
import { signOutAction } from '@/app/auth/actions';

export type { DashboardSection };
export { DASHBOARD_LINKS };

/**
 * The staff shell: a rail, a top bar, and a drawer on a phone.
 *
 * WHY IT CHANGED FROM A HORIZONTAL STRIP
 *
 * The old bar carried eight destinations in one row. Adding Branding and
 * Import menu made ten, which does not fit a 390px screen and does not fit a
 * 1024px tablet either -- the row scrolled sideways, so the two newest screens
 * were the two a person could not see. A vertical rail has room to grow and is
 * the shape every operations product this is competing with uses.
 *
 * THE THREE LAYOUTS, AND WHY EACH ONE
 *
 *   tablet and up   a fixed 244px rail, always visible. The content column is
 *                   padded by exactly its width, so nothing is ever hidden
 *                   behind it. A staff tablet is a counter device: hiding the
 *                   destinations behind a drawer made every screen a two-tap
 *                   trip, and `md` (768px) still leaves 524px of working area.
 *   phone           the same contents as a sheet that rises from the bottom
 *                   edge, with the current screen in the top bar as a tappable
 *                   self-link (the rail is closed, so this is the one visible
 *                   link for where you are). A drawer
 *                   that slides in from the side puts its first item at the
 *                   top of the screen, out of a thumb's reach; the bottom
 *                   third is where the hand already is.
 *
 * Only the box changes between those three: one tree, one order, one set of
 * names, so a destination cannot exist on a laptop and not on a phone.
 *
 * EVERY STAFF SCREEN USES THIS SHELL, INCLUDING THE KITCHEN BOARD
 *
 * The kitchen board used to be exempt: it rendered its own full-screen frame,
 * with its own header and one "Dashboard" link as the only way out. That read
 * as a separate application. A manager watching service moves between the
 * rail and the board dozens of times a shift, and each move threw the venue,
 * the outlet and the way back away.
 *
 * The board now renders this bar like the other nine screens. What it keeps is
 * its density -- a wider content column and its audio controls as page
 * actions -- because that is a layout decision, not a reason to leave the
 * product's navigation behind.
 *
 * A screen is never asked to import this and render it directly: pages render
 * <DashboardBar> on the server and hand it to a client screen as a node (see
 * app/cashier/page.tsx and app/kitchen/page.tsx). Importing it into a client
 * component would pull the sign-out action and its server-only admin imports
 * into the browser bundle.
 */
export function DashboardBar({
  active,
  outlet,
  signOut = true,
  chrome = 'full',
  children,
}: {
  /**
   * Which destination to mark. Optional so a loading skeleton can render this
   * before it knows which screen is coming. With no `active`, nothing claims
   * to be the current page -- which is honest while nothing has loaded yet,
   * and beats the navigation blinking out of existence for the length of the
   * fetch.
   */
  active?: DashboardSection;
  outlet?: OutletBar | null;
  /** Off on the demo screens, where there is nobody signed in to sign out. */
  signOut?: boolean;
  /** `bare` renders the child slot only -- paper views print without navigation. */
  chrome?: 'full' | 'bare';
  children?: ReactNode;
}) {
  const pathname = usePathname();

  /*
   * WHERE WE ARE COMES FROM THE URL.
   *
   * The prop is still accepted -- a skeleton that renders before its page is
   * known can name the section itself, and standalone renders in tests pass one
   * -- but when it is absent the rail works it out from the path. That is what
   * lets the bar be rendered ONCE by the staff layout and still mark the right
   * row on every navigation: a layout does not re-run when the page changes, so
   * a prop threaded from the page would go stale.
   */
  const activeSection = active ?? sectionForPathname(pathname);

  const [open, setOpen] = useState(false);
  /* The drawer moves focus into itself before the page behind is hidden, and
     hands it back to this button on close -- see the inert effect below. */
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  /* GSAP, lazily, for the drawer's rows only -- see components/owner/useRailStagger.ts
     for why this is the surface that needs a timeline and the rest does not. */
  const railRef = useRailStagger<HTMLElement>(open);

  /*
   * THE BAR EARNS ITS EDGE.
   *
   * A sticky bar with a permanent hairline and a permanent shadow is drawn as if
   * there is always something scrolling under it -- at the top of a page there
   * is not, and the line then separates two surfaces that are the same surface.
   * So the edge appears when the page has actually moved.
   *
   * The listener is passive, throttled to one rAF, and only calls setState when
   * the boolean FLIPS: a scroll handler that re-renders on every frame is how a
   * "premium" header turns a phone scroll into a slideshow.
   */
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    let frame = 0;
    const read = () => {
      frame = 0;
      setScrolled(window.scrollY > 4);
    };
    const onScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(read);
    };
    read();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  /* The rail shows what this person can actually open. The role travels with
     the outlet because the same account can own one restaurant and cashier at
     another -- see lib/outlets.ts. With no outlet (demo, signed out) every
     link is drawn, which is the behaviour every screen had before this. */
  const role = outlet?.outlets.find((entry) => entry.id === outlet.activeId)?.role ?? null;
  const operatingMode = outlet?.operatingMode ?? 'mode_b';
  const groups = groupsForRole(role, operatingMode);

  const shortcuts = activeSection === 'overview'
    ? groups.flatMap(group => group.links).filter(link => ['orders', 'kitchen', 'cashier'].includes(link.key))
    : [];

  const activeLink = DASHBOARD_LINKS.find((link) => link.key === activeSection);
  const activeOutlet =
    outlet?.outlets.find((entry) => entry.id === outlet.activeId) ?? outlet?.outlets[0] ?? null;

  // A drawer that stays open after navigating is a trap on a phone: the next
  // screen arrives underneath it and the tap that felt like "go" looks like
  // "nothing happened".
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  // Scroll only the rail. scrollIntoView here would also move the page
  // behind a mobile drawer and lose the operator's place in a long order.
  useEffect(() => {
    const nav = railRef.current?.querySelector('nav');
    const selected = nav?.querySelector('[data-nav-active="true"]');
    if (!nav || !selected) return;
    const reveal = () => {
      const row = selected.getBoundingClientRect();
      const frame = nav.getBoundingClientRect();
      if (row.top < frame.top || row.bottom > frame.bottom) {
        nav.scrollTop += row.top - frame.top - (frame.height - row.height) / 2;
      }
    };
    reveal();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(reveal);
    observer.observe(nav);
    return () => observer.disconnect();
  }, [activeSection, open, railRef, role, operatingMode]);

  // Escape closes it, and the page behind must not scroll while it is open.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [open]);

  // While the drawer covers the page, the page is not there: a screen reader
  // should read the menu, not the dashboard underneath it, and a finger should
  // not land on a card that is hidden behind the sand column.
  //
  // `inert` and `aria-hidden` are what make that true -- they take the page out
  // of the tab order, out of the accessibility tree and out of the pointer's
  // reach. `visibility: hidden` used to do the rest, and it was the wrong tool:
  // it also deleted the page from the text layer, so the ledger's own words
  // stopped existing anywhere while the sheet was open (extraction, print, any
  // reader of the document). The page is moved below the fold instead: still
  // in the document, word for word, but sharing no pixel with the sheet, so the
  // menu is the only thing on screen and nothing behind it counts as a second
  // layer of text.
  useEffect(() => {
    const main = document.getElementById('app-main');
    const bar = document.querySelector<HTMLElement>('[data-bar-scrolled]');
    const targets = [main, bar].filter(Boolean) as HTMLElement[];
    if (!targets.length || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 1023px)');
    if (!mq.matches) return;

    const put = () => {
      /* Chrome refuses aria-hidden on an ancestor of the focused element, and a
         drawer is exactly that case: the tap that opened it left focus on the
         "Open menu" button inside this very bar. Take focus into the sheet
         first, then hide what is behind it. */
      const active = document.activeElement as HTMLElement | null;
      if (active && targets.some((el) => el.contains(active))) {
        closeButtonRef.current?.focus({ preventScroll: true });
      }
      for (const el of targets) {
        el.setAttribute('inert', '');
        el.setAttribute('aria-hidden', 'true');
        el.style.position = 'fixed';
        el.style.insetInline = '0';
        el.style.top = '-100dvh';
      }
    };
    const take = () => {
      for (const el of targets) {
        el.removeAttribute('inert');
        el.removeAttribute('aria-hidden');
        el.style.position = '';
        el.style.insetInline = '';
        el.style.top = '';
      }
    };

    // The drawer only exists below md. Someone who opens it on a phone and then
    // turns the device landscape must get their page back at once: the rail is
    // the desktop chrome, and the page underneath it is not parked anywhere.
    const onWide = (event: MediaQueryListEvent) => {
      if (!event.matches) take();
      else if (open) put();
    };
    mq.addEventListener('change', onWide);
    if (open) put();

    return () => {
      mq.removeEventListener('change', onWide);
      take();
      /* Closing returns the person to the control that opened the sheet. On
         unmount the bar is gone with the page, so there is nowhere to return. */
      if (open && closeButtonRef.current === document.activeElement) {
        menuButtonRef.current?.focus({ preventScroll: true });
      }
    };
  }, [open]);

  if (chrome === 'bare') return <>{children}</>;

  return (
    <>
      {/* The scrim is a sibling, not a parent: tapping anywhere behind the
          drawer closes it without intercepting taps on the drawer itself.
          It is a redundant way out of a sheet that already has a labelled
          close button, so it is not a second control in the accessibility
          tree: two buttons called "Close navigation" made the name ambiguous
          for voice control and for anything that looks a control up by name.
          A pointer dismisses it; the × and Escape are the keyboard paths. */}
      <button
        type="button"
        aria-hidden="true"
        tabIndex={-1}
        onClick={() => setOpen(false)}
        className={[
          'fixed inset-0 z-40 bg-paper transition-opacity duration-200 ease-[var(--o-ease)] sm:bg-[color-mix(in_oklab,var(--p-ink)_36%,transparent)] lg:hidden',
          open ? 'opacity-100' : 'pointer-events-none opacity-0',
        ].join(' ')}
      />

      <aside
        id="app-rail"
        ref={railRef}
        aria-label="Restaurant"
        data-rail-open={open ? 'true' : 'false'}
        className={[
          /* Phone (<640px): full-screen sheet rising from the bottom edge.
             Tablet portrait (640-1023px): sleek 280px left-anchored slide-in drawer
             so portrait tablets keep the entire screen width for tables and ledgers.
             Tablet landscape & desktop (1024px+): persistent fixed 244px orange rail. */
          'dashboard-rail fixed z-50 flex flex-col bg-rail text-rail-ink',
          'shadow-[var(--p-shadow-3)] lg:shadow-none',
          /* Full width as well as full height on phone so taps never leak past the rail. */
          'inset-x-0 inset-y-0 max-h-none rounded-none border-t-0 border-rail-line pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]',
          'transition-transform duration-[280ms] ease-[var(--o-ease)] will-change-transform',
          open ? '' : 'max-lg:invisible',
          open ? 'translate-y-0 sm:translate-x-0' : 'translate-y-full sm:translate-y-0 sm:-translate-x-full',
          'sm:right-auto sm:left-0 sm:w-[280px] sm:border-r',
          'lg:inset-y-0 lg:right-auto lg:left-0 lg:h-dvh lg:w-[244px] lg:max-h-none lg:translate-x-0 lg:translate-y-0 lg:rounded-none lg:border-t-0 lg:border-r lg:pt-0 lg:pb-0',
        ].join(' ')}
      >
        {/* Brand header: locked to the same 56px / 66px height + hairline as the
            adjacent top bar so both halves of the shell share one horizon. */}
        <div className="dash-rail-brand shrink-0 border-b border-rail-line">
          <div className="relative flex h-14 items-center justify-center px-4 sm:h-[66px] lg:px-5">
            <Link
              href="/"
              aria-label="AutoDine"
              className="group inline-flex items-center justify-center rounded-[12px] px-2 py-1 transition-transform duration-150 ease-[var(--o-ease)] hover:-translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <BrandLockup variant="stacked-light" height={46} priority />
            </Link>

            {/* The glyph is decoration and the name is real text. An icon button
                whose only name lives in `aria-label` is invisible to anything
                that reads the page's words -- text extraction and print included
                -- so the label is a visually hidden span and the name comes from
                the content. */}
            <button
              ref={closeButtonRef}
              type="button"
              onClick={() => setOpen(false)}
              className="absolute top-1/2 right-3.5 grid size-8 -translate-y-1/2 place-items-center rounded-[var(--p-r-chip)] text-[18px] leading-none text-rail-ink-64 transition-colors duration-150 hover:bg-[var(--p-rail-hover)] hover:text-rail-ink focus-visible:outline-white lg:hidden"
            >
              <span aria-hidden="true">×</span>
              <span className="sr-only">Close navigation</span>
            </button>
          </div>
        </div>

        <nav aria-label="Restaurant" className="min-h-0 flex-1 overflow-y-auto px-3 pt-2.5 pb-2">
          {groups.map((group) => (
            <div key={group.name} className="mb-2 last:mb-0">
              <div className="px-3.5 pt-1.5 pb-1">
                <span className="text-[10px] font-semibold tracking-[0.18em] text-rail-ink-40 uppercase">
                  {group.name}
                </span>
              </div>
              {group.links.map((link) => {
                const current = link.key === activeSection;
                return (
                  <Link
                    key={link.key}
                    href={link.href}
                    data-nav={link.key}
                    data-nav-active={current ? 'true' : undefined}
                    aria-current={current ? 'page' : undefined}
                    onClick={() => setOpen(false)}
                    data-rail-row="true"
                    className={[
                      'group relative mb-[2px] flex items-center gap-3 rounded-[12px] px-3.5 py-2 text-[13.5px]',
                      'transition-[background-color,color,box-shadow,transform] duration-150 ease-[var(--o-ease)] hover:translate-x-[1px] motion-reduce:hover:translate-x-0',
                      current
                        ? 'bg-[var(--p-rail-active)] font-semibold text-[var(--p-rail-active-ink)]'
                        : 'font-medium text-rail-ink-64 hover:bg-[var(--p-rail-hover)] hover:text-rail-ink',
                    ].join(' ')}
                  >
                    <span
                      aria-hidden="true"
                      className={[
                        'grid size-[18px] shrink-0 place-items-center transition-colors [&_svg]:size-[18px]',
                        current
                          ? 'text-[var(--p-rail-active-ink)]'
                          : 'text-rail-ink-64 group-hover:text-rail-ink',
                      ].join(' ')}
                    >
                      {ICONS[link.key]}
                    </span>
                    <span className="truncate">{link.label}</span>
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Account block anchored at the foot of the orange rail: golden crown,
            venue name, role label, and compact sign-out control. */}
        <div className="relative z-10 shrink-0 px-3 pt-1 pb-3">
          <div className="dash-rail-account rounded-[16px] px-3.5 pt-3.5 pb-2.5 text-center">
            <span aria-hidden="true" className="mx-auto mb-1.5 flex size-6 items-center justify-center text-[var(--dash-crown-light)]">
              <CrownGlyph size={20} filled />
            </span>
            <span className="block truncate text-[13.5px] font-bold tracking-[-0.01em] text-rail-ink">
              {activeOutlet?.name ?? 'AutoDine'}
            </span>
            <span className="mt-0.5 block truncate text-[11.5px] text-rail-ink-40 capitalize">
              {activeOutlet?.role ? activeOutlet.role : 'Owner · Demo account'}
              {operatingMode === 'mode_a' ? ' · Mode A' : ''}
            </span>

            {signOut && (
              <form action={signOutAction} className="mt-2.5 flex justify-center border-t border-rail-line pt-2">
                {/* Shared counter tablet: signing out also revokes the refresh
                    token, so an exported session cannot keep refreshing. */}
                <input type="hidden" name="scope" value="everywhere" />
                <button
                  type="submit"
                  className="inline-flex w-auto cursor-pointer items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] font-semibold text-rail-ink transition-colors duration-150 hover:bg-[var(--p-rail-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                    <path d="m16 17 5-5-5-5" />
                    <path d="M21 12H9" />
                  </svg>
                  Sign out
                </button>
              </form>
            )}
          </div>
        </div>
      </aside>

      {/* The top bar. Solid warm cream paper matching the dashboard shell. */}
      <header
        data-bar-scrolled={scrolled ? 'true' : 'false'}
        className={[
          'dashboard-topbar sticky top-0 z-30 border-b lg:pl-[244px]',
          'transition-shadow duration-200 ease-[var(--o-ease)]',
          scrolled ? 'shadow-[var(--p-shadow-1)]' : 'shadow-none',
        ].join(' ')}
      >
        <div className="flex h-14 items-center gap-2 px-3 sm:h-[66px] sm:gap-3 sm:px-7">
          <button
            ref={menuButtonRef}
            type="button"
            aria-expanded={open}
            aria-controls="app-rail"
            aria-label="Open menu"
            onClick={() => setOpen(true)}
            className="flex shrink-0 items-center gap-1.5 rounded-full bg-[color-mix(in_oklab,var(--p-ink)_7%,transparent)] py-2 pr-3.5 pl-3 text-[12.5px] font-medium text-gink transition-colors duration-150 ease-[var(--o-ease)] hover:bg-[color-mix(in_oklab,var(--p-ink)_11%,transparent)] lg:hidden"
          >
            <span aria-hidden="true" className="flex flex-col gap-[3px]">
              <i className="block h-px w-3.5 bg-current" />
              <i className="block h-px w-3.5 bg-current" />
              <i className="block h-px w-2.5 bg-current" />
            </span>
            Menu
          </button>

          {/* Left side: unified 36px venue pill (interactive switcher when the
              account holds multiple outlets) followed by a breadcrumb chevron
              and the current section link. Matches the 36px height of the
              search pill, notification bell, and avatar on the right. */}
          <div className="flex min-w-0 flex-1 items-center gap-2">
            {outlet && outlet.outlets.length > 1 ? (
              <>
                <div className="dash-venue-pill group relative inline-flex h-9 min-w-0 max-w-full items-center rounded-full">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 z-10 flex items-center text-[var(--dash-crown)]"
                  >
                    <CrownGlyph size={15} filled />
                  </span>
                  <OutletSwitcher
                    outlets={outlet.outlets}
                    activeId={outlet.activeId}
                    next={activeLink?.href ?? '/dashboard'}
                    variant="pill"
                  />
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    width="14"
                    height="14"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="pointer-events-none absolute right-2.5 z-10 text-gink-46 transition-colors duration-150 group-hover:text-gink"
                  >
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </div>
                {activeLink ? (
                  <>
                    {activeSection !== 'overview' ? <BreadcrumbSeparator /> : null}
                    <Link
                      href={activeLink.href}
                      aria-current="page"
                      className={
                        activeSection === 'overview'
                          ? 'sr-only'
                          : 'hidden min-w-0 truncate rounded-[var(--p-r-chip)] px-1 py-0.5 text-[13px] font-medium tracking-[-0.01em] text-gink-64 transition-colors duration-150 hover:text-gink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--p-accent)] sm:inline'
                      }
                    >
                      {activeLink.label}
                    </Link>
                  </>
                ) : null}
              </>
            ) : activeLink && activeSection === 'overview' ? (
              <Link
                href={activeLink.href}
                aria-current="page"
                className="dash-venue-pill inline-flex h-9 min-w-0 max-w-[230px] items-center gap-2 rounded-full pr-3.5 pl-3 text-[13px] font-semibold tracking-[-0.015em] text-gink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--p-accent)]"
              >
                <span aria-hidden="true" className="shrink-0 text-[var(--dash-crown)]">
                  <CrownGlyph size={15} filled />
                </span>
                <span className="truncate">{activeOutlet?.name ?? activeLink.label}</span>
                {activeOutlet ? <span className="sr-only"> — {activeLink.label}</span> : null}
              </Link>
            ) : (
              <>
                {activeOutlet ? (
                  <span className="dash-venue-pill hidden h-9 max-w-[230px] shrink-0 items-center gap-2 rounded-full pr-3.5 pl-3 text-[13px] font-semibold tracking-[-0.015em] text-gink sm:inline-flex">
                    <span aria-hidden="true" className="shrink-0 text-[var(--dash-crown)]">
                      <CrownGlyph size={15} filled />
                    </span>
                    <span className="truncate">{activeOutlet.name}</span>
                  </span>
                ) : null}
                {activeOutlet && activeLink ? <BreadcrumbSeparator /> : null}
                {activeLink ? (
                  <Link
                    href={activeLink.href}
                    aria-current="page"
                    className={
                      activeOutlet
                        ? 'min-w-0 truncate rounded-[var(--p-r-chip)] px-1 py-0.5 text-[13px] font-semibold tracking-[-0.01em] text-gink transition-colors duration-150 hover:text-gink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--p-accent)] sm:font-medium sm:text-gink-64'
                        : 'dash-venue-pill inline-flex h-9 min-w-0 max-w-[230px] items-center gap-2 rounded-full pr-3.5 pl-3 text-[13px] font-semibold tracking-[-0.015em] text-gink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--p-accent)]'
                    }
                  >
                    {!activeOutlet ? (
                      <span
                        aria-hidden="true"
                        className="grid size-[16px] shrink-0 place-items-center text-[var(--dash-orange)] [&_svg]:size-[15px]"
                      >
                        {ICONS[activeLink.key]}
                      </span>
                    ) : null}
                    <span className="truncate">{activeLink.label}</span>
                  </Link>
                ) : (
                  <span className="truncate text-[13px] font-semibold tracking-[-0.01em] text-gink">
                    Dashboard
                  </span>
                )}
              </>
            )}
          </div>

          <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-2.5">
            {operatingMode === 'mode_a' && (
              <Link
                href="/dashboard/settings#settings-operating-mode"
                className="hidden rounded-full border border-hair bg-paper px-2.5 py-1 text-[11.5px] font-medium text-gink-62 transition-colors hover:text-gink md:inline-flex"
              >
                {outlet?.posIntegrationName
                  ? `Alongside ${outlet.posIntegrationName}`
                  : 'Mode A · Alongside POS'}
              </Link>
            )}
            <div className="hidden sm:block">
              <ShellSearch
                onLaunch={() => setOpen(false)}
                role={role}
                operatingMode={operatingMode}
              />
            </div>
            {children}
            <span
              title={activeOutlet?.name ?? 'AutoDine'}
              aria-hidden="true"
              className="dash-avatar-circle grid size-8 shrink-0 place-items-center rounded-full text-[11.5px] font-bold tracking-[0.03em] sm:size-9"
            >
              {initialsOf(activeOutlet?.name ?? 'AutoDine')}
            </span>
          </div>
        </div>
      </header>
      {shortcuts.length > 0 && (
        <nav aria-label="Service shortcuts" inert={open} className="service-shortcuts lg:hidden print:hidden">
          {shortcuts.map(link => (
            <Link key={link.key} href={link.href}>
              <span aria-hidden="true">{ICONS[link.key]}</span>
              {link.label}
            </Link>
          ))}
        </nav>
      )}
    </>
  );
}

/** Two letters, for the venue avatar. */
function initialsOf(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((word) => word[0]?.toUpperCase() ?? '')
      .join('') || 'A'
  );
}

/** Decorative breadcrumb chevron between the venue pill and current section label. */
function BreadcrumbSeparator() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="14"
      height="14"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="hidden shrink-0 text-gink-46 sm:block"
    >
      <path d="m9 6 6 6-6 6" />
    </svg>
  );
}

/** Small royal crown glyph shared by the rail footer and top-bar venue pill. */
function CrownGlyph({ size = 18, filled = false }: { size?: number; filled?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={filled ? '1.3' : '1.75'}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 17.5 4.5 8l4.8 4L12 6l2.7 6 4.8-4 1.5 9.5Z" />
      <path d="M4 20h16" strokeWidth="1.9" />
    </svg>
  );
}

/**
 * One icon per destination, crisp 1.8px stroke aligned on a 24px optical grid.
 */
const ICONS: Record<DashboardSection, ReactNode> = {
  overview: (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.85">
      <path d="M3.5 11 12 4l8.5 7" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M6 9.5V19a1 1 0 0 0 1 1h3.5v-5.2h3V20H17a1 1 0 0 0 1-1V9.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  menus: (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 4v6.5a2.5 2.5 0 0 0 5 0V4" />
      <path d="M7.5 4v16" />
      <path d="M16 4v16" />
      <path d="M16 4c2.2 0 3.5 2 3.5 4.8 0 2.1-1.3 3.4-3.5 3.7" />
    </svg>
  ),
  tables: (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
      <rect x="4" y="4" width="6.5" height="6.5" rx="1.2" />
      <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.2" />
      <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.2" />
      <path d="M13.5 13.5h2.5v2.5h-2.5zM17.5 13.5H20V16M13.5 18v2h2.5M18 18h2v2h-2z" strokeLinecap="round" />
    </svg>
  ),
  orders: (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8">
      <rect x="5" y="3.5" width="14" height="17" rx="2" strokeLinejoin="round" />
      <path d="M8.5 8.5h7M8.5 12h7M8.5 15.5h4.5" strokeLinecap="round" />
    </svg>
  ),
  kitchen: (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6.5 14v5h11v-5" />
      <path d="M6.5 14a3.5 3.5 0 0 1-.8-6.9 4.5 4.5 0 0 1 8.6-1 4.2 4.2 0 0 1 4 .9 3.5 3.5 0 0 1-.8 7" />
      <path d="M6.5 16.5h11" />
    </svg>
  ),
  cashier: (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
      <rect x="3.5" y="6.5" width="17" height="11.5" rx="2" />
      <path d="M3.5 11h17" strokeLinecap="round" />
      <path d="M7.5 14.5h3.5" strokeLinecap="round" />
    </svg>
  ),
  invoices: (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M5.5 3.5h9l4 4v13h-13z" strokeLinejoin="round" />
      <path d="M14.5 3.5v4h4M8.5 12h7M8.5 15.5h5" strokeLinecap="round" />
    </svg>
  ),
  kot: (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
      <path d="M6 3.5h12v17l-2.5-1.5L13 20.5 11 19 8.5 20.5 6 19z" />
      <path d="M9 8.5h6M9 12h6M9 15.5h3.5" strokeLinecap="round" />
    </svg>
  ),
  branding: (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8">
      <circle cx="12" cy="12" r="7.5" />
      <circle cx="12" cy="12" r="2.6" />
    </svg>
  ),
  import: (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M12 4.5v9" strokeLinecap="round" />
      <path d="M8.5 10 12 13.5 15.5 10" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M5 16.5v2.5h14v-2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  reports: (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M5 19.5v-6M10 19.5V7M15 19.5v-9M20 19.5V4.5" strokeLinecap="round" />
    </svg>
  ),
  subscription: (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8">
      <rect x="3.5" y="7" width="17" height="11" rx="2" strokeLinejoin="round" />
      <path d="M3.5 11h17" strokeLinecap="round" />
      <path d="m7 14.5 1.8 1.7 3.2-3.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  settings: (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8">
      <circle cx="12" cy="12" r="3" />
      <path
        d="M12 3.5v2.2M12 18.3v2.2M4.6 8l1.9 1.1M17.5 14.9l1.9 1.1M4.6 16l1.9-1.1M17.5 9.1l1.9-1.1"
        strokeLinecap="round"
      />
    </svg>
  ),
};

'use client';

/**
 * The landing bar's phone menu and scroll state. Flush and transparent over
 * the hero photo at scroll top (matching the full-bleed reference hero), then
 * settling into a clean warm-cream sticky strip once the page starts moving.
 */

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { BrandLockup, BrandMark } from '@/components/BrandMark';
import { AuthHandoffLink } from '@/components/AuthHandoffLink';

const NAV_LINKS = [
  { label: 'Product', href: '/#product', id: 'product' },
  { label: 'How it works', href: '/#how', id: 'how' },
  { label: 'Screens', href: '/#screens', id: 'screens' },
  { label: 'Pricing', href: '/pricing', id: 'pricing' },
] as const;

export function HomeNav({
  activePricing = false,
  glass = false,
  signIn = true,
  cta = { label: 'Create account', href: '/signup' },
}: {
  activePricing?: boolean;
  /** Landing hero mode: the photo runs edge-to-edge behind the bar until scroll. */
  glass?: boolean;
  /** The account screen you are already on drops its own shortcut. */
  signIn?: boolean;
  /** The bar's one action; the auth screens point it at the other page. */
  cta?: { label: string; href: string } | null;
} = {}) {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [active, setActive] = useState<string | null>(activePricing ? 'pricing' : null);
  const reduce = useReducedMotion();

  useEffect(() => {
    let frame = 0;
    const sections = NAV_LINKS.map((link) => document.getElementById(link.id)).filter(
      (node): node is HTMLElement => node !== null,
    );
    const ordered = [...sections].sort((a, b) => a.offsetTop - b.offsetTop);

    const update = () => {
      frame = 0;
      setScrolled(window.scrollY > 18);
      if (activePricing || ordered.length === 0) return;
      let current: string | null = null;
      const whySection = document.getElementById('why');
      if (whySection && whySection.getBoundingClientRect().top <= 220) {
        current = 'product';
      }
      for (const section of ordered) {
        if (section.getBoundingClientRect().top <= 160) current = section.id;
      }
      setActive(current);
    };

    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [activePricing]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    const onResize = () => {
      if (window.innerWidth >= 768) setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize, { passive: true });
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
    };
  }, [open]);

  const onHeroTop = glass && !scrolled && !open;

  return (
    <header
      className={[
        'sticky top-0 z-50 transition-[background-color,border-color,box-shadow,backdrop-filter] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]',
        onHeroTop
          ? 'border-b border-transparent bg-transparent'
          : 'border-b border-[#EAE1D2]/90 bg-[#FAF5EC]/95 shadow-[0_10px_30px_-24px_rgba(32,24,14,0.35)] backdrop-blur-xl',
      ].join(' ')}
      data-scrolled={scrolled ? '' : undefined}
    >
      <div
        className={[
          'mx-auto flex max-w-[1260px] items-center gap-2.5 px-4 transition-[height] duration-300 sm:gap-3.5 sm:px-6 lg:gap-7 lg:px-8',
          scrolled ? 'h-[62px] lg:h-[66px]' : 'h-[66px] sm:h-[74px] lg:h-[78px]',
        ].join(' ')}
      >
        <Link
          href="/"
          aria-label="AutoDine home"
          data-brand-handoff
          className="shrink-0 rounded-full text-cream transition-opacity duration-300 hover:opacity-80"
        >
          <BrandLockup height={36} className="hidden lg:block" priority />
          <BrandLockup height={28} className="hidden sm:block lg:hidden" priority />
          <BrandMark size={32} className="sm:hidden" priority />
        </Link>

        <nav aria-label="Primary" className="hidden min-w-0 flex-1 md:block">
          <ul className="flex items-center gap-0.5 lg:gap-2">
            {NAV_LINKS.map((link) => {
              const current = active === link.id;
              return (
                <li key={link.id} className="shrink-0">
                  <Link
                    href={link.href}
                    prefetch={false}
                    aria-current={current ? 'page' : undefined}
                    className={[
                      'group relative inline-flex h-10 items-center gap-1 whitespace-nowrap px-2 text-[12.5px] font-semibold transition-colors duration-200 lg:px-3.5 lg:text-[13.5px]',
                      current
                        ? 'text-[#112E26]'
                        : 'text-[#182B25]/85 hover:text-[#112E26]',
                    ].join(' ')}
                  >
                    {link.label}
                    <span
                      aria-hidden="true"
                      className={[
                        'absolute inset-x-2 bottom-1 h-[2.5px] origin-left rounded-full bg-[#FF6B1A] transition-transform duration-300 ease-[cubic-bezier(0.22,0.61,0.36,1)] lg:inset-x-3.5',
                        current ? 'scale-x-100' : 'scale-x-0 group-hover:scale-x-100 group-focus-visible:scale-x-100',
                      ].join(' ')}
                    />
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="ml-auto flex shrink-0 items-center gap-2 lg:gap-3">
          {signIn ? (
            <AuthHandoffLink
              href="/login"
              prefetch={false}
              className={[
                'hidden h-9 items-center justify-center whitespace-nowrap rounded-full px-3.5 text-[12.5px] font-semibold transition-all duration-200 md:inline-flex lg:h-10 lg:px-5 lg:text-[13.5px]',
                onHeroTop
                  ? 'border border-[#16382E]/18 bg-[#FAF5EC]/80 text-[#122D25] backdrop-blur-sm hover:border-[#16382E]/35 hover:bg-[#FAF5EC] lg:border-white/35 lg:bg-[#5c7260]/50 lg:text-white lg:shadow-[0_6px_16px_-10px_rgba(12,34,26,0.55)] lg:backdrop-blur-md lg:hover:border-white/55 lg:hover:bg-[#495f4d]/65'
                  : 'border border-transparent bg-transparent text-[#162822] hover:bg-[#EFE7D8]/70 hover:text-[#10241E]',
              ].join(' ')}
            >
              Sign in
            </AuthHandoffLink>
          ) : null}
          {cta ? (
            <AuthHandoffLink
              href={cta.href}
              prefetch={false}
              className="group inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#FF6B1A] px-3.5 text-[12.5px] font-semibold text-white shadow-[0_8px_18px_-6px_rgba(255,107,26,0.55)] transition-[background-color,transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:bg-[#E85B13] hover:shadow-[0_12px_22px_-6px_rgba(232,91,19,0.55)] active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#FF6B1A] motion-reduce:transition-none motion-reduce:hover:translate-y-0 sm:h-10 sm:gap-2 sm:px-4 sm:text-[13px] lg:h-[42px] lg:px-6 lg:text-[13.5px]"
            >
              {cta.label}
              <span
                aria-hidden="true"
                className="transition-transform duration-300 group-hover:translate-x-0.5 motion-reduce:transition-none"
              >
                →
              </span>
            </AuthHandoffLink>
          ) : null}
          <button
            type="button"
            aria-expanded={open}
            aria-controls="home-nav-menu"
            aria-label={open ? 'Close menu' : 'Open menu'}
            onClick={() => setOpen((value) => !value)}
            className={[
              'grid size-10 shrink-0 place-items-center rounded-full border transition-colors duration-200 md:hidden',
              onHeroTop
                ? 'border-[#16382E]/20 bg-[#FAF5EC]/85 text-[#122D25] backdrop-blur-sm hover:bg-[#FAF5EC]'
                : 'border-[#16382E]/18 bg-[#FAF5EC]/70 text-[#122D25] hover:bg-[#EFE7D8]/80',
            ].join(' ')}
          >
            <span aria-hidden="true" className="relative block h-[11px] w-4">
              <span
                className={[
                  'absolute left-0 top-0 h-px w-full bg-current transition-transform duration-300',
                  open ? 'translate-y-[5px] rotate-45' : '',
                ].join(' ')}
              />
              <span
                className={[
                  'absolute left-0 top-[5px] h-px w-full bg-current transition-opacity duration-200',
                  open ? 'opacity-0' : 'opacity-100',
                ].join(' ')}
              />
              <span
                className={[
                  'absolute left-0 top-[10px] h-px w-full bg-current transition-transform duration-300',
                  open ? '-translate-y-[5px] -rotate-45' : '',
                ].join(' ')}
              />
            </span>
          </button>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {open ? (
          <motion.nav
            id="home-nav-menu"
            aria-label="Primary (mobile)"
            className="mx-3 mb-3 overflow-hidden rounded-[24px] border border-ink-line bg-[#FAF5EC]/98 px-2 py-2 shadow-[0_24px_50px_-30px_rgba(28,27,24,0.45)] backdrop-blur-xl sm:mx-5 md:hidden"
            initial={reduce ? false : { height: 0, opacity: 0, y: -6 }}
            animate={{ height: 'auto', opacity: 1, y: 0 }}
            exit={reduce ? undefined : { height: 0, opacity: 0, y: -6 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
          >
            <ul className="flex flex-col">
              {NAV_LINKS.map((link, index) => {
                const current = active === link.id;
                return (
                  <li key={link.id}>
                    <a
                      href={link.href}
                      aria-current={current ? 'page' : undefined}
                      onClick={() => setOpen(false)}
                      className={[
                        'flex items-baseline justify-between rounded-2xl px-4 py-3 text-[15px] font-medium transition-colors duration-200',
                        current
                          ? 'bg-[#EEF2E6] font-semibold text-[#0F3524]'
                          : 'text-[#162822] hover:bg-forest-soft/50',
                      ].join(' ')}
                    >
                      {link.label}
                      <span
                        aria-hidden="true"
                        className={[
                          'font-display text-[11px] italic',
                          current ? 'text-[#E85B13]' : 'text-mute-dim',
                        ].join(' ')}
                      >
                        0{index + 1}
                      </span>
                    </a>
                  </li>
                );
              })}
              <li className="mt-1 border-t border-ink-line/80 pt-1">
                {signIn ? (
                  <Link
                    href="/login"
                    prefetch={false}
                    onClick={() => setOpen(false)}
                    className="block rounded-2xl px-4 py-3 text-[15px] font-medium text-[#162822] transition-colors duration-200 hover:bg-forest-soft/50"
                  >
                    Sign in
                  </Link>
                ) : null}
                {cta ? (
                  <Link
                    href={cta.href}
                    prefetch={false}
                    onClick={() => setOpen(false)}
                    className={
                      signIn
                        ? 'mt-0.5 block rounded-2xl px-4 py-3 text-[15px] font-semibold text-[#E85B13]'
                        : 'block rounded-2xl px-4 py-3 text-[15px] font-semibold text-[#E85B13]'
                    }
                  >
                    {cta.label} →
                  </Link>
                ) : null}
              </li>
            </ul>
          </motion.nav>
        ) : null}
      </AnimatePresence>
    </header>
  );
}

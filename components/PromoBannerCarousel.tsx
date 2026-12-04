'use client';

import Image from 'next/image';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { MAX_PROMO_BANNERS, type PromoBannerSlide } from '@/lib/branding/promo-banners';
import { CrownMark } from '@/components/GuestDecor';

const DEFAULT_INTERVAL_MS = 4000;
const SWIPE_THRESHOLD_PX = 36;

export type PromoBannerCarouselProps = {
  slides: ReadonlyArray<PromoBannerSlide>;
  /** Optional restaurant name displayed as a subtle royal eyebrow on captioned slides. */
  venueName?: string;
  /** Optional restaurant tagline displayed beneath the eyebrow. */
  venueTagline?: string;
  /** Milliseconds between auto-slides. Defaults to 4000ms. */
  intervalMs?: number;
  /** Disable auto-sliding for static owner previews. Defaults to true. */
  autoPlay?: boolean;
  /** Tighter height for compact phone mockups inside the dashboard preview. */
  compact?: boolean;
  className?: string;
};

/**
 * Split a headline on its first comma so e.g. `"Royal Taste, Right Here!"`
 * renders crisp white on line 1 and warm gold on line 2 — matching the
 * editorial hero banner reference while keeping single-phrase titles clean.
 */
function splitHeadline(title: string): [string, string | null] {
  const comma = title.indexOf(',');
  if (comma > 1 && comma < title.length - 2) {
    return [title.slice(0, comma + 1).trim(), title.slice(comma + 1).trim()];
  }
  return [title, null];
}

/**
 * Auto-sliding custom banner carousel for the post-QR guest menu (1–4 slides).
 *
 * - 0 slides: renders nothing.
 * - 1 slide: static cinematic hero card with no dots or timer.
 * - 2–4 slides: smooth horizontal auto-slide, touch swipe, elongated orange
 *   pill active dot, keyboard arrows, pause on hover/focus/touch/hidden-tab,
 *   and automatic respect for `prefers-reduced-motion`.
 * - Optional title/subtitle: when BOTH are blank, the uploaded graphic is
 *   displayed edge-to-edge with NO dark scrim so custom designed posters stay
 *   completely untouched.
 */
export function PromoBannerCarousel({
  slides: rawSlides,
  venueName,
  venueTagline,
  intervalMs = DEFAULT_INTERVAL_MS,
  autoPlay = true,
  compact = false,
  className = '',
}: PromoBannerCarouselProps) {
  const slides = rawSlides.slice(0, MAX_PROMO_BANNERS);
  const count = slides.length;
  const reduceMotion = useReducedMotion();

  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [tabHidden, setTabHidden] = useState(false);
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);

  const activeIndex = count > 0 ? index % count : 0;

  const goTo = useCallback(
    (next: number) => {
      if (count <= 1) return;
      setIndex(((next % count) + count) % count);
    },
    [count],
  );

  const step = useCallback(
    (delta: number) => {
      if (count <= 1) return;
      setIndex((current) => (((current + delta) % count) + count) % count);
    },
    [count],
  );

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVisibility = () => setTabHidden(document.visibilityState === 'hidden');
    onVisibility();
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  const shouldSlide = autoPlay && count > 1 && !paused && !tabHidden && !reduceMotion;

  useEffect(() => {
    if (!shouldSlide) return;
    const timer = window.setInterval(() => {
      setIndex((current) => (current + 1) % count);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [shouldSlide, count, intervalMs]);

  if (count === 0) return null;

  return (
    <section
      aria-label="Featured banners"
      aria-roledescription={count > 1 ? 'carousel' : undefined}
      data-promo-carousel=""
      data-slide-count={count}
      data-active-slide={activeIndex}
      className={className}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setPaused(false);
        }
      }}
      onKeyDown={(event) => {
        if (count <= 1) return;
        if (event.key === 'ArrowLeft') {
          event.preventDefault();
          step(-1);
        } else if (event.key === 'ArrowRight') {
          event.preventDefault();
          step(1);
        }
      }}
    >
      <div
        className={[
          'group relative w-full overflow-hidden bg-[#141712] shadow-g2 ring-1 ring-black/10',
          compact
            ? 'aspect-[16/9] rounded-[16px]'
            : 'aspect-[16/10] min-h-[194px] max-h-[260px] rounded-[24px]',
        ].join(' ')}
        onTouchStart={(event) => {
          if (count <= 1) return;
          const touch = event.touches[0];
          if (!touch) return;
          touchStartX.current = touch.clientX;
          touchStartY.current = touch.clientY;
          setPaused(true);
        }}
        onTouchEnd={(event) => {
          if (count <= 1) return;
          const startX = touchStartX.current;
          const startY = touchStartY.current;
          touchStartX.current = null;
          touchStartY.current = null;
          setPaused(false);
          const touch = event.changedTouches[0];
          if (startX === null || startY === null || !touch) return;
          const dx = touch.clientX - startX;
          const dy = touch.clientY - startY;
          if (Math.abs(dx) >= SWIPE_THRESHOLD_PX && Math.abs(dx) > Math.abs(dy)) {
            step(dx < 0 ? 1 : -1);
          }
        }}
        onTouchCancel={() => {
          touchStartX.current = null;
          touchStartY.current = null;
          setPaused(false);
        }}
      >
        <div
          data-promo-track=""
          className={[
            'flex h-full w-full',
            reduceMotion ? '' : 'transition-transform duration-500 ease-out',
          ].join(' ')}
          style={{ transform: `translate3d(-${activeIndex * 100}%, 0, 0)` }}
        >
          {slides.map((slide, i) => {
            const hasCopy = Boolean(slide.title || slide.subtitle);
            const [lineOne, lineTwo] = slide.title ? splitHeadline(slide.title) : ['', null];
            return (
              <div
                key={slide.id}
                role={count > 1 ? 'group' : undefined}
                aria-roledescription={count > 1 ? 'slide' : undefined}
                aria-label={count > 1 ? `Banner ${i + 1} of ${count}` : undefined}
                aria-hidden={i !== activeIndex ? true : undefined}
                data-promo-slide={i}
                className="relative h-full w-full shrink-0 overflow-hidden"
              >
                <Image
                  src={slide.imageUrl}
                  alt={slide.title ?? `Featured banner ${i + 1}`}
                  fill
                  priority={i === 0}
                  sizes={compact ? '320px' : '(max-width: 760px) 100vw, 720px'}
                  className="object-cover object-center"
                />
                {hasCopy ? (
                  <>
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-linear-to-r from-[rgb(13_16_12/0.93)] via-[rgb(13_16_12/0.68)] to-[rgb(13_16_12/0.1)]"
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-14 bg-linear-to-t from-[rgb(12_11_9/0.65)] to-transparent"
                    />
                    <div
                      className={[
                        'absolute inset-y-0 left-0 flex max-w-[68%] flex-col justify-center',
                        compact ? 'px-3.5 pb-4' : 'px-5 pb-5 sm:max-w-[60%] sm:px-7',
                      ].join(' ')}
                    >
                      {venueName && !compact ? (
                        <div className="mb-1.5 flex items-center gap-1.5 text-[var(--g-gold)]">
                          <CrownMark className="size-4 shrink-0" />
                          <span className="g-serif truncate text-[12px] font-medium tracking-[0.02em] text-white/90">
                            {venueName}
                          </span>
                        </div>
                      ) : null}
                      {venueTagline && !compact ? (
                        <span className="mb-1.5 hidden truncate text-[8.5px] font-medium tracking-[0.16em] text-white/55 uppercase sm:block">
                          {venueTagline}
                        </span>
                      ) : null}
                      {slide.title ? (
                        <p
                          className={[
                            'g-serif m-0 font-bold tracking-[-0.02em] text-white',
                            compact
                              ? 'text-[14px] leading-[1.12]'
                              : 'text-[22px] leading-[1.08] sm:text-[28px]',
                          ].join(' ')}
                        >
                          <span className="block">{lineOne}</span>
                          {lineTwo ? (
                            <span className="block text-[#f6c478]">{lineTwo}</span>
                          ) : null}
                        </p>
                      ) : null}
                      {slide.subtitle ? (
                        <div
                          className={[
                            'mt-2 flex items-center gap-1.5 text-white/85',
                            compact ? 'text-[9.5px]' : 'text-[11.5px] sm:text-[13px]',
                          ].join(' ')}
                        >
                          <span aria-hidden="true" className="hidden h-px w-3 bg-[#f6c478]/65 sm:inline-block" />
                          <span className="line-clamp-2 leading-snug">{slide.subtitle}</span>
                        </div>
                      ) : null}
                    </div>
                  </>
                ) : null}
              </div>
            );
          })}
        </div>

        {count > 1 && !compact ? (
          <>
            <button
              type="button"
              onClick={() => step(-1)}
              aria-label="Previous banner"
              className="hidden sm:grid absolute top-1/2 left-2.5 z-10 size-7 -translate-y-1/2 place-items-center rounded-full bg-[rgb(12_11_9/0.46)] text-white opacity-0 backdrop-blur-xs transition group-hover:opacity-100 focus-visible:opacity-100"
            >
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M14.5 6L8.5 12l6 6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => step(1)}
              aria-label="Next banner"
              className="hidden sm:grid absolute top-1/2 right-2.5 z-10 size-7 -translate-y-1/2 place-items-center rounded-full bg-[rgb(12_11_9/0.46)] text-white opacity-0 backdrop-blur-xs transition group-hover:opacity-100 focus-visible:opacity-100"
            >
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M9.5 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </>
        ) : null}

        {count > 1 ? (
          <div
            role="tablist"
            aria-label="Choose banner"
            data-promo-dots=""
            className="absolute inset-x-0 bottom-3 z-10 flex items-center justify-center gap-1.5"
          >
            {slides.map((slide, i) => {
              const active = i === activeIndex;
              return (
                <button
                  key={slide.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-label={`Show banner ${i + 1}`}
                  onClick={() => goTo(i)}
                  style={
                    active
                      ? { backgroundColor: 'var(--brand-primary, var(--g-cta))' }
                      : undefined
                  }
                  className={[
                    'h-[6px] rounded-full transition-all duration-300',
                    active ? 'w-5' : 'w-[6px] bg-white/60 hover:bg-white/90',
                  ].join(' ')}
                />
              );
            })}
          </div>
        ) : null}
      </div>
    </section>
  );
}

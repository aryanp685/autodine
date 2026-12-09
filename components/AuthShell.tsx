'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { BrandLockup } from '@/components/BrandMark';

export const authButtonClass =
  'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[var(--auth-btn)] px-6 py-2.5 text-[14px] font-semibold tracking-[-0.005em] text-white shadow-[0_12px_26px_-14px_rgba(194,65,12,0.6)] transition-[background-color,transform,box-shadow] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-px hover:bg-[var(--auth-btn-hover)] hover:shadow-[0_16px_30px_-14px_rgba(168,65,10,0.6)] focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-[var(--auth-accent-ink)] disabled:cursor-not-allowed disabled:opacity-55 disabled:shadow-none disabled:hover:translate-y-0 motion-reduce:transition-none motion-reduce:hover:translate-y-0';

const TRUST_PILLARS = [
  {
    label: 'Fast Setup',
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" />
      </svg>
    ),
  },
  {
    label: 'Secure & Reliable',
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
        <path d="m9 12 2 2 4-4" />
      </svg>
    ),
  },
  {
    label: 'Dedicated Support',
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 14v-2a9 9 0 0 1 18 0v2" />
        <rect x="2" y="13" width="4" height="6" rx="1.8" />
        <rect x="18" y="13" width="4" height="6" rx="1.8" />
        <path d="M18 19a3 3 0 0 1-3 3h-2" />
      </svg>
    ),
  },
  {
    label: 'Trusted by Restaurants',
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="m12 3 2.8 5.68 6.27.91-4.54 4.42 1.07 6.25L12 17.3l-5.6 2.96 1.07-6.25-4.54-4.42 6.27-.91L12 3Z" />
      </svg>
    ),
  },
] as const;

export type AuthTagline = {
  line1: string;
  line2: string;
};

const DEFAULT_TAGLINE: AuthTagline = {
  line1: 'Build a Smarter',
  line2: 'Restaurant Business',
};

function ScriptCallout({ tagline, compact = false }: { tagline: AuthTagline; compact?: boolean }) {
  return (
    <div
      className={`-rotate-[8deg] text-center ${
        compact ? 'max-w-[190px] sm:max-w-[230px]' : 'max-w-[230px] lg:max-w-[280px] xl:max-w-[330px]'
      }`}
    >
      {/* One text block with its underline inside it: the whole callout tilts as
          a single element, so no tilted box sits beside another and the only
          glyph boxes are the lines of this one paragraph. */}
      <p
        className={`auth-script leading-[1.12] text-[var(--auth-script)] ${
          compact
            ? 'text-[1.45rem] sm:text-[1.8rem]'
            : 'text-[clamp(1.45rem,2.6vw,2.75rem)]'
        }`}
      >
        {tagline.line1}
        <br />
        {tagline.line2}
        <svg
          aria-hidden="true"
          viewBox="0 0 260 22"
          fill="none"
          className={`mx-auto mt-1 block overflow-visible ${compact ? 'h-[11px] w-[76%]' : 'h-[14px] w-[74%] xl:h-[18px]'}`}
        >
          <path
            d="M12 16.5C68 5.2 166 1.8 248 6.4"
            stroke="var(--auth-accent)"
            strokeWidth="4.4"
            strokeLinecap="round"
          />
          <path
            d="M16 17C76 6.8 172 3.4 246 7.4"
            stroke="var(--auth-accent-bright)"
            strokeWidth="1.6"
            strokeLinecap="round"
            opacity="0.7"
          />
        </svg>
      </p>
    </div>
  );
}

/**
 * The editorial warm-ivory shell shared across every signed-out account screen.
 *
 * Full-bleed sunlit kitchen & illustrated chef scene seamlessly feathered into
 * warm ivory, visible on ALL screen widths (side-by-side split from `700px` up
 * so split-pane previews and tablets show the exact reference layout, and a
 * seamless compact kitchen + chef showcase banner on narrow phone viewports).
 */
export function AuthShell({
  sceneLabel = 'Restaurant kitchen illustration',
  tagline = DEFAULT_TAGLINE,
  eyebrow,
  title,
  lede,
  children,
  action,
  notes,
  notesTitle = 'What this build actually does',
  compactCard = false,
  showFooterLegal = false,
}: {
  /** Accessible landmark label for the right-side editorial scene. */
  sceneLabel?: string;
  /** Two-line tilted script tagline beside the chef illustration. */
  tagline?: AuthTagline;
  eyebrow: string;
  title: ReactNode;
  lede: ReactNode;
  children: ReactNode;
  /** The single action switching between account states (e.g. Sign in <> Sign up). */
  action?: { prompt: string; label: string; href: string };
  /** Quiet factual notes displayed below the card when a screen needs them. */
  notes?: ReactNode[];
  notesTitle?: string;
  /** Tighter internal rhythm for multi-field forms (e.g. signup) so the full page fits above the fold. */
  compactCard?: boolean;
  /** Render quiet Privacy / Terms links under the card for screens without an inline legal line. */
  showFooterLegal?: boolean;
}) {
  return (
    <div
      data-surface="owner"
      data-auth-shell
      className="relative flex min-h-dvh flex-col overflow-x-clip bg-[var(--auth-canvas)] text-[var(--auth-heading)] antialiased"
    >
      {/* Stage wrapper: holds the full-bleed chef background flush down to the trust bar */}
      <div className="relative flex flex-1 flex-col justify-between overflow-hidden">
        {/* Seamless warm-ivory-to-kitchen illustration on tablet, split-pane & desktop (700px+) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 hidden overflow-hidden min-[700px]:block"
        >
          <img
            src="/img/auth-chef-kitchen.webp"
            alt=""
            className="h-full w-full select-none object-cover object-[96%_36%] md:object-[92%_36%] lg:object-[82%_36%] xl:object-[right_36%]"
            decoding="async"
            fetchPriority="high"
          />
          {/* Soft ivory feather behind the left form card only on narrower split-pane widths */}
          <div className="absolute inset-0 bg-[linear-gradient(90deg,var(--auth-canvas)_0%,var(--auth-canvas)_40%,rgba(250,247,239,0.72)_50%,transparent_60%)] lg:bg-[linear-gradient(90deg,var(--auth-canvas)_0%,var(--auth-canvas)_31%,rgba(250,247,239,0.58)_42%,transparent_52%)] xl:hidden" />
        </div>

        {/* Minimal top header */}
        <header className="relative z-20 mx-auto flex w-full max-w-[1400px] items-center justify-between gap-3 px-4 pt-3.5 pb-1 sm:px-8 lg:px-14 lg:pt-4">
          <Link
            href="/"
            aria-label="AutoDine — go to home page"
            className="inline-flex shrink-0 items-center rounded-lg py-0.5 transition-opacity hover:opacity-90"
          >
            <BrandLockup variant="horizontal" height={34} className="sm:h-[38px] xl:h-[40px]" priority />
          </Link>

          {action ? (
            <div className="flex items-center gap-2.5 sm:gap-3.5">
              <span className="hidden text-[12.5px] font-medium text-[var(--auth-heading)] min-[820px]:inline lg:text-[13.5px]">
                {action.prompt}
              </span>
              <Link
                href={action.href}
                className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full border border-[var(--auth-pill-border)] bg-[var(--auth-pill-bg)] px-4 py-1.5 text-[12.5px] font-semibold text-[var(--auth-accent-ink)] shadow-[0_3px_12px_-6px_rgba(165,98,32,0.22)] transition-all hover:border-[var(--auth-pill-hover-border)] hover:bg-[var(--auth-pill-hover-bg)] hover:text-[var(--auth-accent-ink-strong)] sm:min-h-[40px] sm:px-5 sm:text-[13.5px]"
              >
                <span>{action.label}</span>
                <span aria-hidden="true" className="text-[14px] leading-none">
                  →
                </span>
              </Link>
            </div>
          ) : null}
        </header>

        {/* Compact seamless illustrated chef banner for narrow viewports / phones (< 700px) */}
        <div
          aria-hidden="true"
          className="relative z-10 mx-auto mt-1 h-[156px] w-full overflow-hidden sm:h-[205px] min-[700px]:hidden"
        >
          <img
            src="/img/auth-chef-kitchen.webp"
            alt=""
            className="h-full w-full select-none object-cover object-[86%_24%]"
            decoding="async"
            fetchPriority="high"
          />
          <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,var(--auth-canvas)_0%,rgba(250,247,239,0.72)_34%,transparent_60%)]" />
          <div className="pointer-events-none absolute inset-x-0 top-0 h-5 bg-[linear-gradient(180deg,var(--auth-canvas),transparent)]" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-9 bg-[linear-gradient(0deg,var(--auth-canvas),transparent)]" />
          <div className="pointer-events-none absolute inset-y-0 left-4 flex items-center pb-2 sm:left-8">
            <ScriptCallout tagline={tagline} compact />
          </div>
        </div>

        {/* Main split stage */}
        <main
          data-auth-enhanced=""
          className="relative z-10 mx-auto grid w-full max-w-[1400px] flex-1 items-center gap-4 px-4 py-3 sm:px-8 min-[700px]:grid-cols-[minmax(328px,372px)_minmax(0,1fr)] min-[700px]:px-6 min-[700px]:py-3 md:grid-cols-[minmax(350px,392px)_minmax(0,1fr)] lg:grid-cols-[minmax(405px,456px)_minmax(0,1fr)] lg:px-14 lg:py-3 xl:grid-cols-[minmax(438px,492px)_minmax(0,1fr)]"
        >
          <div className="auth-rise mx-auto w-full max-w-[492px] min-[700px]:mx-0">
            <section
              data-auth-card
              className={`relative rounded-[22px] border border-[var(--auth-card-border)] bg-[var(--p-card)] shadow-[0_20px_54px_-28px_rgba(44,30,14,0.18),0_3px_14px_-6px_rgba(44,30,14,0.06)] lg:rounded-[24px] ${
                compactCard
                  ? 'px-5 py-4 sm:px-7 sm:py-5 lg:px-8 lg:py-5 xl:px-9 xl:py-6'
                  : 'px-5 py-6 sm:px-8 sm:py-7 lg:px-9 lg:py-8 xl:px-10 xl:py-9'
              }`}
            >
              <p className="inline-flex items-center gap-2 rounded-full border border-[var(--auth-eyebrow-border)] bg-[var(--auth-eyebrow-bg)] px-3 py-1 text-[11.5px] font-medium tracking-[-0.005em] text-[var(--auth-heading)] sm:px-3.5 sm:text-[12px]">
                <span
                  aria-hidden="true"
                  className="size-2 shrink-0 rounded-full bg-[var(--auth-accent)]"
                />
                {eyebrow}
              </p>

              <h1
                className={`font-bold tracking-[-0.032em] text-[var(--auth-heading)] ${
                  compactCard
                    ? 'mt-2.5 text-[clamp(1.6rem,2.4vw,2.2rem)] leading-[1.06]'
                    : 'mt-3.5 text-[clamp(1.75rem,2.8vw,2.55rem)] leading-[1.07]'
                }`}
              >
                {title}
              </h1>

              <p
                className={`text-[13px] leading-[1.46] text-[var(--p-ink-64)] xl:text-[14px] ${
                  compactCard ? 'mt-1.5' : 'mt-2.5 max-w-[38ch]'
                }`}
              >
                {lede}
              </p>

              <div className={compactCard ? 'mt-3.5' : 'mt-5'}>{children}</div>
            </section>

            {notes && notes.length > 0 ? (
              <aside data-auth-notes className="mt-4 px-2">
                <p className="text-[10.5px] font-semibold tracking-[0.1em] text-[var(--p-ink-46)] uppercase">
                  {notesTitle}
                </p>
                <ul className="m-0 mt-2 flex list-none flex-col gap-1.5 p-0">
                  {notes.map((note, index) => (
                    <li
                      key={index}
                      className="flex gap-2.5 text-[11.5px] leading-[1.5] text-[var(--p-ink-46)] [&_strong]:font-medium [&_strong]:text-[var(--p-ink-64)]"
                    >
                      <span
                        aria-hidden="true"
                        className="mt-[7px] size-1 shrink-0 rounded-full bg-[var(--p-ink-46)]/60"
                      />
                      <span>{note}</span>
                    </li>
                  ))}
                </ul>
              </aside>
            ) : null}

            {showFooterLegal ? (
              <nav
                aria-label="Account pages"
                className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 px-1 text-[11.5px] text-[var(--p-ink-46)]"
              >
                <Link
                  href="/terms"
                  prefetch={false}
                  className="font-medium text-[var(--auth-accent-ink)] transition-colors hover:text-[var(--auth-accent-ink-strong)]"
                >
                  Terms of Service
                </Link>
                <span aria-hidden="true">·</span>
                <Link
                  href="/privacy"
                  prefetch={false}
                  className="font-medium text-[var(--auth-accent-ink)] transition-colors hover:text-[var(--auth-accent-ink-strong)]"
                >
                  Privacy Policy
                </Link>
              </nav>
            ) : null}
          </div>

          {/* Right floating handwritten tagline placed cleanly beside the illustrated chef */}
          <aside
            aria-label={sceneLabel}
            className="auth-rise auth-rise-delay pointer-events-none hidden select-none min-[700px]:flex min-[700px]:h-full min-[700px]:items-start min-[700px]:justify-start min-[700px]:pt-[8%] min-[700px]:pl-[1%] lg:items-center lg:pt-0 lg:pb-[26%] lg:pl-[3%] xl:pb-[28%] xl:pl-[6%]"
          >
            <ScriptCallout tagline={tagline} />
          </aside>
        </main>
      </div>

      {/* Bottom 4-pillar trust strip — sits flush beneath the full-bleed chef stage */}
      <footer
        data-auth-trust-bar
        className="relative z-20 w-full shrink-0 border-t border-[var(--auth-bar-border)] bg-[var(--auth-canvas)]"
      >
        <ul className="mx-auto grid w-full max-w-[1400px] list-none grid-cols-2 px-3 py-2 sm:px-8 min-[700px]:grid-cols-4 min-[700px]:divide-x min-[700px]:divide-[var(--auth-divider)] lg:px-12 lg:py-3">
          {TRUST_PILLARS.map((item) => (
            <li
              key={item.label}
              className="flex items-center justify-center gap-1.5 px-1.5 py-1 text-[11.5px] font-medium whitespace-nowrap text-[var(--auth-heading)] sm:gap-2 sm:px-2.5 min-[700px]:py-0.5 lg:gap-2.5 lg:text-[13.5px]"
            >
              <span className="shrink-0 text-[var(--auth-accent)]">{item.icon}</span>
              <span>{item.label}</span>
            </li>
          ))}
        </ul>
      </footer>
    </div>
  );
}

import Link from 'next/link';
import type { ReactNode } from 'react';
import { BrandLockup } from '@/components/BrandMark';
import { SiteFooter } from '@/components/SiteFooter';
import { LEGAL_LAST_UPDATED, SITE_CONTACT } from '@/lib/site-contact';

export type LegalDocKey = 'privacy' | 'terms';

export type LegalHighlight = {
  label: string;
  value: string;
};

export type LegalTocItem = {
  id: string;
  number: string;
  title: string;
};

/**
 * Shared warm-ivory editorial reading layout for /privacy and /terms.
 *
 * Uses the unified public AutoDine palette (#FAF7EF warm ivory, #FFFEFC cards,
 * #102E24 deep forest ink, and #EE7623 AutoDine orange) and pulls operator
 * identity and contact details from lib/site-contact.ts so footers and legal
 * pages remain consistent everywhere.
 */
export function LegalPage({
  activeDoc,
  kicker,
  title,
  titleAccent,
  lede,
  lastUpdated = LEGAL_LAST_UPDATED,
  highlights = [],
  toc = [],
  children,
  address,
  phone,
}: {
  activeDoc: LegalDocKey;
  kicker: string;
  title: string;
  titleAccent?: string;
  lede: string;
  lastUpdated?: string;
  highlights?: LegalHighlight[];
  toc?: LegalTocItem[];
  children: ReactNode;
  address?: string;
  phone?: string;
}) {
  const companion =
    activeDoc === 'privacy'
      ? { label: 'Terms of Service', href: '/terms' }
      : { label: 'Privacy Policy', href: '/privacy' };

  return (
    <div className="public-landing min-h-dvh overflow-x-clip bg-[#FAF7EF] text-[#102E24] antialiased">
      {/* Minimal sticky top header matching the redesigned auth shell */}
      <header className="sticky top-0 z-30 border-b border-[#EAE0D1] bg-[#FAF7EF]/95">
        <div className="mx-auto flex h-16 max-w-[1180px] items-center justify-between gap-4 px-5 sm:px-8">
          <Link
            href="/"
            aria-label="AutoDine — go to home page"
            className="inline-flex shrink-0 items-center rounded-lg py-1 transition-opacity hover:opacity-90"
          >
            <BrandLockup variant="horizontal" height={34} className="sm:h-[38px]" priority />
          </Link>

          <nav aria-label="Legal navigation" className="flex items-center gap-2 sm:gap-3">
            <Link
              href="/pricing"
              className="hidden rounded-full px-3.5 py-2 text-[13px] font-medium text-[#3F4E47] transition-colors hover:bg-[#F2EAE0] hover:text-[#102E24] sm:inline-flex"
            >
              Pricing
            </Link>
            <Link
              href="/login"
              className="hidden rounded-full px-3.5 py-2 text-[13px] font-medium text-[#3F4E47] transition-colors hover:bg-[#F2EAE0] hover:text-[#102E24] sm:inline-flex"
            >
              Sign in
            </Link>
            <Link
              href="/signup"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-[#EEDBC3] bg-[#FDF7ED] px-4 py-1.5 text-[13px] font-semibold text-[#C95D0A] shadow-[0_3px_12px_-6px_rgba(165,98,32,0.22)] transition-all hover:border-[#E5C39C] hover:bg-[#FFF4E3] hover:text-[#B54E04]"
            >
              <span>Create account</span>
              <span aria-hidden="true">→</span>
            </Link>
          </nav>
        </div>
      </header>

      {/* Hero banner */}
      <div className="relative border-b border-[#EAE0D1] bg-[radial-gradient(ellipse_62%_55%_at_18%_0%,rgba(238,118,35,0.08),transparent_68%),radial-gradient(ellipse_48%_50%_at_86%_12%,rgba(16,46,36,0.045),transparent_65%),#FAF7EF]">
        <div className="mx-auto max-w-[1180px] px-5 pt-10 pb-10 sm:px-8 sm:pt-14 sm:pb-12">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <p className="inline-flex items-center gap-2 rounded-full border border-[#ECE2D4] bg-[#FFFEFC] px-3.5 py-1.5 text-[12px] font-medium text-[#102E24] shadow-[0_2px_8px_-4px_rgba(44,30,14,0.1)]">
                <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-[#EE7623]" />
                {kicker}
              </p>
              <span className="text-[12px] font-medium text-[#68726C]">
                Last updated: {lastUpdated}
              </span>
            </div>

            {/* Quick switcher between Privacy Policy and Terms of Service */}
            <div
              role="navigation"
              aria-label="Switch legal document"
              className="inline-flex items-center rounded-full border border-[#E6DAC8] bg-[#F4ECE0]/80 p-1"
            >
              <Link
                href="/privacy"
                aria-current={activeDoc === 'privacy' ? 'page' : undefined}
                className={`rounded-full px-4 py-1.5 text-[12.5px] font-semibold transition-all ${
                  activeDoc === 'privacy'
                    ? 'bg-[#FFFEFC] text-[#102E24] shadow-[0_2px_8px_-3px_rgba(44,30,14,0.18)]'
                    : 'text-[#526058] hover:text-[#102E24]'
                }`}
              >
                Privacy Policy
              </Link>
              <Link
                href="/terms"
                aria-current={activeDoc === 'terms' ? 'page' : undefined}
                className={`rounded-full px-4 py-1.5 text-[12.5px] font-semibold transition-all ${
                  activeDoc === 'terms'
                    ? 'bg-[#FFFEFC] text-[#102E24] shadow-[0_2px_8px_-3px_rgba(44,30,14,0.18)]'
                    : 'text-[#526058] hover:text-[#102E24]'
                }`}
              >
                Terms of Service
              </Link>
            </div>
          </div>

          <h1 className="display mt-5 max-w-[19ch] text-[clamp(2.1rem,4.4vw,3.3rem)] leading-[1.06] font-semibold tracking-[-0.03em] text-[#102E24]">
            {title}
            {titleAccent ? (
              <>
                {' '}
                <span className="italic text-[#EE7623]">{titleAccent}</span>
              </>
            ) : null}
          </h1>

          <p className="mt-4 max-w-[66ch] text-[15px] leading-[1.65] text-[#3F4E47] sm:text-[15.5px]">
            {lede}
          </p>

          {highlights.length > 0 ? (
            <dl className="m-0 mt-7 grid grid-cols-2 gap-3 p-0 lg:grid-cols-4">
              {highlights.map((item) => (
                <div
                  key={item.label}
                  className="rounded-2xl border border-[#ECE2D4] bg-[#FFFEFC] px-4 py-3.5 shadow-[0_6px_22px_-16px_rgba(44,30,14,0.18)]"
                >
                  <dt className="m-0 text-[11px] font-semibold tracking-[0.06em] text-[#C95D0A] uppercase">
                    {item.label}
                  </dt>
                  <dd className="m-0 mt-1 break-words text-[11.5px] font-semibold leading-snug text-[#102E24] sm:text-[13.5px]">
                    {item.value}
                  </dd>
                </div>
              ))}
            </dl>
          ) : null}

          <div className="mt-6 flex items-start gap-3 rounded-2xl border border-[#EEDBC3] bg-[#FDF7ED] px-4 py-3 text-[13px] leading-[1.55] text-[#3F4E47]">
            <span
              aria-hidden="true"
              className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-[#EE7623]/15 text-[#C95D0A]"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10" />
                <path d="M12 16v-4" />
                <path d="M12 8h.01" />
              </svg>
            </span>
            <p>
              Published by <strong className="font-semibold text-[#102E24]">{SITE_CONTACT.operator}</strong>.
              This document sits alongside our{' '}
              <Link
                href={companion.href}
                className="font-semibold text-[#C95D0A] underline decoration-[#EEDBC3] underline-offset-4 transition-colors hover:text-[#B54E04] hover:decoration-[#C95D0A]"
              >
                {companion.label}
              </Link>
              , and both apply to use of the AutoDine platform.
            </p>
          </div>
        </div>
      </div>

      {/* Main editorial reading stage */}
      <main className="mx-auto max-w-[1180px] px-5 py-10 sm:px-8 sm:py-12">
        {/* Mobile quick-jump chips */}
        {toc.length > 0 ? (
          <nav
            aria-label="Jump to section"
            className="mb-6 flex gap-2 overflow-x-auto pb-2 lg:hidden"
          >
            {toc.map((item) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#E6DAC8] bg-[#FFFEFC] px-3.5 py-1.5 text-[12px] font-medium text-[#102E24] transition-colors hover:border-[#EE7623] hover:text-[#C95D0A]"
              >
                <span className="text-[11px] font-semibold text-[#EE7623]">{item.number}</span>
                <span>{item.title}</span>
              </a>
            ))}
          </nav>
        ) : null}

        <div
          className={
            toc.length > 0
              ? 'grid gap-8 lg:grid-cols-[268px_minmax(0,1fr)] xl:gap-10'
              : 'mx-auto max-w-[820px]'
          }
        >
          {/* Sticky desktop contents sidebar */}
          {toc.length > 0 ? (
            <aside className="hidden lg:block">
              <div className="sticky top-24 space-y-4">
                <nav
                  aria-label="Table of contents"
                  className="max-h-[calc(100dvh-16rem)] overflow-y-auto rounded-2xl border border-[#ECE2D4] bg-[#FFFEFC] p-4 shadow-[0_12px_32px_-24px_rgba(44,30,14,0.22)]"
                >
                  <p className="px-2 text-[11px] font-semibold tracking-[0.12em] text-[#68726C] uppercase">
                    On this page
                  </p>
                  <ol className="m-0 mt-2.5 list-none space-y-0.5 p-0">
                    {toc.map((item) => (
                      <li key={item.id}>
                        <a
                          href={`#${item.id}`}
                          className="group flex items-start gap-2.5 rounded-xl px-2 py-1.5 text-[12.5px] leading-snug font-medium text-[#3F4E47] transition-colors hover:bg-[#FAF6F0] hover:text-[#102E24]"
                        >
                          <span className="mt-0.5 shrink-0 font-mono text-[10.5px] font-semibold text-[#EE7623]">
                            {item.number}
                          </span>
                          <span className="group-hover:text-[#102E24]">{item.title}</span>
                        </a>
                      </li>
                    ))}
                  </ol>
                </nav>

                <div className="rounded-2xl border border-[#EEDBC3] bg-[#FDF7ED] p-4">
                  <p className="text-[11px] font-semibold tracking-[0.1em] text-[#C95D0A] uppercase">
                    Privacy &amp; grievance contact
                  </p>
                  <p className="mt-1.5 text-[13px] font-semibold text-[#102E24]">
                    {SITE_CONTACT.operator}
                  </p>
                  <a
                    href={`mailto:${SITE_CONTACT.email}`}
                    className="mt-1 inline-block break-all text-[12.5px] font-medium text-[#C95D0A] underline decoration-[#EEDBC3] underline-offset-3 transition-colors hover:text-[#B54E04]"
                  >
                    {SITE_CONTACT.email}
                  </a>
                  <p className="mt-2 text-[11.5px] leading-relaxed text-[#526058]">
                    For legal notices, consent withdrawal, access, correction, deletion, or billing
                    queries. Send from your registered account email for verification.
                  </p>
                </div>
              </div>
            </aside>
          ) : null}

          {/* Numbered reading sections */}
          <div className="space-y-4 sm:space-y-5">
            {children}

            {/* Bottom operator & grievance contact card */}
            <section className="rounded-[22px] border border-[#EEDBC3] bg-[#FDF7ED] p-6 sm:p-7">
              <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-[11px] font-semibold tracking-[0.12em] text-[#C95D0A] uppercase">
                    Legal, privacy &amp; grievance desk
                  </p>
                  <h2 className="mt-1.5 text-[18px] font-bold tracking-[-0.02em] text-[#102E24]">
                    Contact {SITE_CONTACT.operator}
                  </h2>
                  <p className="mt-1.5 max-w-[54ch] text-[13.5px] leading-[1.6] text-[#3F4E47]">
                    Send privacy requests (access, correction, consent withdrawal, or deletion),
                    billing questions, or grievances to{' '}
                    <a
                      href={`mailto:${SITE_CONTACT.email}`}
                      className="font-semibold text-[#C95D0A] underline decoration-[#EEDBC3] underline-offset-3 hover:text-[#B54E04]"
                    >
                      {SITE_CONTACT.email}
                    </a>
                    . To protect restaurant accounts, requests are verified against the registered
                    owner identity before action is taken.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 sm:shrink-0 sm:flex-col sm:items-stretch">
                  <a
                    href={`mailto:${SITE_CONTACT.email}`}
                    className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-full bg-[#EE7623] px-5 py-2 text-[13px] font-semibold text-white shadow-[0_10px_22px_-12px_rgba(238,118,35,0.75)] transition-all hover:-translate-y-px hover:bg-[#D86414]"
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <rect x="3" y="5" width="18" height="14" rx="2.5" />
                      <path d="m4 7 8 6 8-6" />
                    </svg>
                    <span>Email AutoDine</span>
                  </a>
                  <Link
                    href={companion.href}
                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full border border-[#E6DAC8] bg-[#FFFEFC] px-4 py-1.5 text-[12.5px] font-semibold text-[#102E24] transition-colors hover:border-[#EE7623] hover:text-[#C95D0A]"
                  >
                    <span>Read {companion.label}</span>
                    <span aria-hidden="true">→</span>
                  </Link>
                </div>
              </div>
            </section>
          </div>
        </div>
      </main>

      <SiteFooter
        fineRight={activeDoc === 'privacy' ? 'Privacy Policy · autodine.in' : 'Terms of Service · autodine.in'}
        address={address}
        phone={phone}
      />
    </div>
  );
}

export function LegalSection({
  id,
  number,
  title,
  icon,
  children,
}: {
  id?: string;
  number?: string;
  title: string;
  icon?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      className="scroll-mt-24 rounded-[22px] border border-[#ECE2D4] bg-[#FFFEFC] p-6 shadow-[0_14px_38px_-30px_rgba(44,30,14,0.28)] sm:p-7"
    >
      <div className="flex items-start gap-3.5">
        {number ? (
          <span
            aria-hidden="true"
            className="grid size-9 shrink-0 place-items-center rounded-xl border border-[#F3D8BE] bg-[#FFF4E8] text-[12px] font-bold text-[#C95D0A]"
          >
            {icon ?? number}
          </span>
        ) : null}
        <div className="min-w-0 flex-1">
          {number ? (
            <p className="text-[11px] font-semibold tracking-[0.12em] text-[#C95D0A] uppercase">
              Section {number}
            </p>
          ) : null}
          <h2 className="mt-0.5 text-[18px] font-bold tracking-[-0.02em] text-[#102E24] sm:text-[19px]">
            {title}
          </h2>
          <div className="mt-3 space-y-3 text-[14.5px] leading-[1.72] text-[#3F4E47] [&_a]:font-medium [&_a]:text-[#C95D0A] [&_a]:underline [&_a]:decoration-[#EEDBC3] [&_a]:underline-offset-3 [&_a:hover]:text-[#B54E04] [&_ul]:m-0 [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5">
            {children}
          </div>
        </div>
      </div>
    </section>
  );
}

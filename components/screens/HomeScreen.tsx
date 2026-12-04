import Image from 'next/image';
import Link from 'next/link';
import { PLANS, capabilitiesFor } from '@/lib/plans';
import { inr } from '@/lib/demo-data';
import { SiteMotion } from '@/components/SiteMotion';
import { SectionRail } from '@/components/marketing/SectionRail';
import { SITE_CONTACT } from '@/lib/site-contact';
import { HomeNav } from '@/components/HomeNav';
import { BrandLockup } from '@/components/BrandMark';
import { HeroMenuDemo } from '@/components/marketing/HeroMenuDemo';
import { HeroVisualMotion } from '@/components/marketing/HeroVisualMotion';
import { HowItWorksSection } from '@/components/marketing/HowItWorksSection';
import { AuthHandoffLink } from '@/components/AuthHandoffLink';
import { CornerGarden, Sprig } from '@/components/marketing/Botanical';
import { TRIAL_DAYS } from '@/lib/trial';

/**
 * The landing page.
 *
 * REBUILT IN TAILWIND
 *
 * The public surface follows the owner's reference sheet: cream paper, deep
 * forest panels, one burnt-saffron action colour, a soft serif display face
 * and olive botanical line work. The palette lives in one place
 * (`app/globals.css`, `.public-landing`) so a colour can never drift between
 * sections; this file only composes with those tokens.
 *
 * WHAT DID NOT CHANGE, ON PURPOSE
 *
 * The claims. Three tests pin them: no sample-menu detour, the "N things work"
 * count derived from the real lists rather than typed, and every plan card
 * linking to its own plan. A re-skin is exactly when a marketing page starts
 * quietly lying, so the assertions stay.
 *
 * MOTION
 *
 * SiteMotion (GSAP + ScrollTrigger) drives [data-reveal] and [data-stagger].
 * It stamps data-motion-ready and reverts everything under reduced motion, so
 * nothing here depends on JavaScript to be readable. The botanical sway and
 * the phone drift are CSS-only and opt in through the same media query.
 */

/**
 * Footer links: a full 44 px touch row on phones (two columns keep the footer
 * short), compact inline text from `sm` up, and the same visible focus ring as
 * every other link on the page.
 */
const FOOTER_LINK =
  'inline-flex min-h-11 items-center py-1 transition-colors hover:text-brass-strong focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brass sm:min-h-0';

const FEATURES = [
  {
    title: 'Let guests take their time.',
    body: 'Order dishes, portions and notes on any phone — no app needed.',
    role: 'For your guests',
    icon: 'M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1ZM10 6h4M11 18h2',
  },
  {
    title: 'Keep the pass in the picture.',
    body: 'Live kitchen tickets with table, items and guest notes.',
    role: 'For the kitchen',
    icon: 'M4 5h16v14H4V5ZM8 9h8M8 13h5M8 16h3',
  },
  {
    title: 'Update the menu, not the paper.',
    body: 'Change prices or mark items sold out directly from your dashboard.',
    role: 'For the menu manager',
    icon: 'M4 5h10M4 10h7M4 15h5m4 3 7-7-3-3-7 7-1 4 4-1ZM16 9l3 3',
  },
  {
    title: 'Keep billed and paid separate.',
    body: 'Review the table bill and record cash, card or UPI at the counter.',
    role: 'For the counter',
    icon: 'M6 3h12v18l-3-2-3 2-3-2-3 2V3ZM9 7h6M9 11h6M9 15h3',
  },
];

/* -------------------------------------------------------------- pieces */

function Eyebrow({ children, tone = 'dark' }: { children: string; tone?: 'dark' | 'light' }) {
  return (
    <p
      className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[10.5px] font-bold uppercase tracking-[0.14em] ${
        tone === 'dark'
          ? 'border border-[#F4D6B8] bg-[#FFF1E3] text-[#B95308]'
          : 'border border-white/25 bg-white/10 text-white'
      }`}
    >
      <span aria-hidden="true" className="size-1.5 rounded-full bg-brass" />
      {children}
    </p>
  );
}

function Tick({ tone = 'dark' }: { tone?: 'dark' | 'light' }) {
  return (
    <span
      aria-hidden="true"
      className={`mt-0.5 grid size-4 shrink-0 place-items-center rounded-full ${
        tone === 'dark' ? 'bg-forest-soft text-forest' : 'bg-white/12 text-brass-soft'
      }`}
    >
      <svg viewBox="0 0 12 12" width="9" height="9" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="m2.5 6.2 2.3 2.3 4.7-5" />
      </svg>
    </span>
  );
}

export function Home() {
  return (
    <div className="public-landing min-h-screen overflow-x-clip bg-ink text-cream antialiased">
      <SiteMotion />
      <div data-page-progress className="page-progress" aria-hidden="true" />
      <HomeNav glass />
      <SectionRail />
      <main>
        <Hero />
        <Problem />
        <Features />
        <HowItWorksSection />
        <Screens />
        <Pricing />
      </main>
      <Close />
    </div>
  );
}

/* ----------------------------------------------------------------- hero */

function HeroLeafBranch({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 180 340"
      fill="none"
      className={className}
    >
      <path
        d="M32 332C58 250 88 164 136 22"
        stroke="#2c5338"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      {/* Back-right lush leaves */}
      <path
        d="M120 74C138 42 162 24 172 22C171 42 158 72 120 74Z"
        fill="#5e7f4e"
      />
      <path
        d="M104 128C136 102 164 96 178 100C165 122 140 138 104 128Z"
        fill="#7f9b63"
      />
      <path
        d="M104 128C132 114 156 108 171 103"
        stroke="#3e5e39"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      <path
        d="M84 188C118 160 150 156 168 164C152 188 122 204 84 188Z"
        fill="#537749"
      />
      <path
        d="M84 188C115 174 142 169 160 166"
        stroke="#304e32"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      <path
        d="M64 252C102 222 138 220 158 232C138 256 104 270 64 252Z"
        fill="#74945a"
      />
      <path
        d="M64 252C98 238 128 234 148 233"
        stroke="#385735"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      {/* Leftward paired leaves */}
      <path
        d="M114 90C96 58 92 34 98 18C115 32 124 58 114 90Z"
        fill="#88a369"
      />
      <path
        d="M92 154C68 122 60 92 66 72C86 88 99 118 92 154Z"
        fill="#668752"
      />
      <path
        d="M72 216C44 184 36 154 44 134C66 150 78 180 72 216Z"
        fill="#7f9b63"
      />
      <path
        d="M52 280C22 248 16 218 24 198C46 214 58 246 52 280Z"
        fill="#4f7146"
      />
      <path
        d="M42 322C74 294 114 292 134 306C112 328 76 338 42 322Z"
        fill="#43653d"
      />
    </svg>
  );
}

function WhyCornerSprig({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 180 180"
      fill="none"
      className={className}
    >
      <path
        d="M12 172C42 126 78 86 126 38"
        stroke="#4a6345"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path
        d="M118 46C124 22 140 8 156 4C154 22 142 40 118 46Z"
        fill="#788f64"
      />
      <path
        d="M90 78C72 52 70 28 78 12C94 26 100 52 90 78Z"
        fill="#8da274"
      />
      <path
        d="M84 86C110 70 138 68 158 78C140 94 114 98 84 86Z"
        fill="#6b8358"
      />
      <path
        d="M56 120C36 92 34 66 44 48C62 64 68 92 56 120Z"
        fill="#778e62"
      />
      <path
        d="M52 126C82 110 112 110 132 122C112 138 82 142 52 126Z"
        fill="#96aa7d"
      />
      <path
        d="M28 158C8 134 4 108 14 90C32 106 38 132 28 158Z"
        fill="#617950"
      />
      <path
        d="M90 78C84 56 80 36 80 20M84 86C108 80 130 78 148 79M56 120C50 96 46 74 46 58M52 126C78 121 102 120 122 122"
        stroke="#e8ecd9"
        strokeWidth="1"
        strokeLinecap="round"
        opacity="0.7"
      />
    </svg>
  );
}

function Hero() {
  return (
    <section
      data-hero
      aria-labelledby="hero-heading"
      className="relative isolate -mt-[66px] overflow-hidden bg-[#FBF8F2] pb-8 sm:-mt-[74px] sm:pb-12 lg:-mt-[78px] lg:pb-14"
    >
      {/* Subtle sunlit café bokeh photo softly feathered on all four sides into
          the continuous #FBF8F2 warm ivory canvas — no dark-green slab and no
          hard horizontal cutoff seam into the next section. */}
      <div className="pointer-events-none absolute inset-0 -z-20">
        <div className="absolute inset-0 lg:inset-y-0 lg:left-[32%] lg:right-0">
          <Image
            src="/img/hero-cafe-bg.jpg"
            alt=""
            fill
            priority
            sizes="(min-width: 1024px) 68vw, 100vw"
            className="object-cover object-[58%_42%] opacity-65 lg:opacity-75"
          />
        </div>
        {/* Laptop/desktop left & right seamless fade into #FBF8F2 */}
        <div className="hidden absolute inset-0 bg-[linear-gradient(96deg,#FBF8F2_0%,#FBF8F2_34%,rgba(251,248,242,0.92)_46%,rgba(251,248,242,0.28)_64%,rgba(251,248,242,0.22)_82%,#FBF8F2_100%)] lg:block" />
        {/* Mobile/tablet vertical readability veil melting softly into #FBF8F2 */}
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(251,248,242,0.96)_0%,rgba(251,248,242,0.88)_44%,rgba(251,248,242,0.45)_72%,#FBF8F2_100%)] lg:hidden" />
        {/* Top soft ivory wash under sticky nav */}
        <div className="absolute inset-x-0 top-0 h-28 bg-[linear-gradient(180deg,rgba(251,248,242,0.9)_0%,rgba(251,248,242,0.45)_55%,transparent_100%)]" />
        {/* Bottom continuous melt straight into #why with zero hard break */}
        <div className="absolute inset-x-0 bottom-0 h-44 bg-[linear-gradient(180deg,transparent_0%,rgba(251,248,242,0.58)_38%,rgba(251,248,242,0.92)_72%,#FBF8F2_100%)] lg:h-56" />
        {/* Whisper-soft warm amber halo behind the tilted hero phone */}
        <div className="hidden absolute right-[8%] top-[14%] h-[460px] w-[460px] rounded-full bg-[radial-gradient(circle,rgba(232,117,22,0.11)_0%,rgba(245,235,218,0.25)_48%,transparent_72%)] lg:block" />
      </div>

      {/* Charming bottom-left illustrated robin resting softly on the warm ivory floor */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-4 left-2 z-10 hidden w-[78px] md:block lg:w-[92px] xl:left-4 xl:w-[110px]"
      >
        <Image
          src="/img/hero-robin.webp"
          alt=""
          width={320}
          height={310}
          priority
          className="h-auto w-full select-none"
        />
      </div>

      <div className="relative mx-auto grid max-w-[1260px] gap-8 px-4 pb-2 pt-24 sm:gap-10 sm:px-6 sm:pt-28 md:pt-32 lg:min-h-[650px] lg:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)] lg:items-center lg:gap-6 lg:px-8 lg:pt-28 xl:min-h-[700px]">
        {/* Left column — centered editorial on tablet portrait, bold left stack on desktop */}
        <div className="relative z-10 mx-auto max-w-[36rem] text-center md:max-w-[40rem] lg:mx-0 lg:max-w-[38rem] lg:pb-12 lg:pl-4 lg:text-left xl:pb-10 xl:pl-6">
          <h1
            id="hero-heading"
            className="display text-[clamp(2.25rem,9vw,3.35rem)] font-bold leading-[1.03] tracking-[-0.032em] text-[#172B23] sm:text-[clamp(3rem,6.4vw,4.15rem)] lg:text-[clamp(3.35rem,4.9vw,4.85rem)]"
          >
            <span className="block overflow-hidden pb-[0.04em]">
              <span className="block" data-line>Every table,</span>
            </span>
            <span className="block overflow-hidden pb-[0.04em]">
              <span className="block" data-line>one seamless</span>
            </span>
            <span className="block overflow-hidden pb-[0.08em]">
              <span className="block text-[#E87516]" data-line>experience.</span>
            </span>
          </h1>

          <p
            className="mx-auto mt-5 max-w-[34ch] text-pretty text-[15.5px] font-medium leading-[1.55] text-[#42524A] sm:mt-6 sm:text-[18px] lg:mx-0 lg:max-w-[36ch] lg:text-[19px]"
            data-hero-step
          >
            Scan the table card. Order on the phone.
            <br className="hidden sm:inline" />{' '}
            Keep the table and kitchen connected.
          </p>

          <div
            className="mt-7 flex flex-col items-stretch justify-center gap-3 sm:mt-8 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3.5 lg:mt-9 lg:justify-start"
            data-hero-step
          >
            <AuthHandoffLink
              href="/signup"
              className="group inline-flex min-h-[50px] items-center justify-center gap-2.5 rounded-full bg-[#E87516] px-7 text-[14.5px] font-semibold text-white shadow-[0_14px_28px_-10px_rgba(232,117,22,0.52)] transition-[background-color,transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:bg-[#D1640C] hover:shadow-[0_18px_32px_-10px_rgba(209,100,12,0.56)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#E87516] motion-reduce:transition-none motion-reduce:hover:translate-y-0 sm:min-h-[54px] sm:px-8 sm:text-[15px]"
            >
              Start {TRIAL_DAYS}-day trial
              <span
                aria-hidden="true"
                className="transition-transform duration-300 group-hover:translate-x-0.5 motion-reduce:transition-none"
              >
                →
              </span>
            </AuthHandoffLink>
            <Link
              href="/#how"
              className="group inline-flex min-h-[50px] items-center justify-center gap-3 rounded-full border border-[#DFD1BE] bg-white/90 px-6 text-[14.5px] font-semibold text-[#172B23] shadow-[0_2px_10px_-4px_rgba(23,43,35,0.08)] backdrop-blur-xs transition-colors duration-200 hover:border-[#E87516]/50 hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#E87516] sm:min-h-[54px] sm:px-7 sm:text-[15px]"
            >
              <span
                aria-hidden="true"
                className="grid size-6 shrink-0 place-items-center rounded-full bg-[#FFF1E3] text-[#E87516] transition-transform duration-200 group-hover:scale-105 motion-reduce:transition-none"
              >
                <svg viewBox="0 0 12 12" width="9" height="9" fill="currentColor">
                  <path d="M4.1 2.6 9.4 6 4.1 9.4V2.6Z" />
                </svg>
              </span>
              See how it works
            </Link>
          </div>
        </div>

        {/* Right column — upright crisp phone on mobile, tilted hero showcase on laptop/desktop */}
        <div
          className="relative z-10 mx-auto w-full max-w-[296px] self-end pt-1 sm:max-w-[348px] md:max-w-[368px] lg:mx-0 lg:ml-auto lg:mr-6 lg:max-w-[368px] lg:pt-6 xl:mr-12 xl:max-w-[396px]"
          data-hero-step
        >
          <div data-hero-visual className="relative">
            {/* Soft olive-green botanical stem emerging lightly beside the phone */}
            <HeroLeafBranch className="botanical-sway pointer-events-none absolute -right-11 bottom-3 -z-10 hidden h-[270px] w-auto opacity-80 md:block lg:-right-14 lg:bottom-6 lg:h-[320px] xl:-right-16 xl:h-[350px]" />

            <HeroVisualMotion className="relative">
              <div className="origin-bottom translate-y-1 rotate-0 pb-2 sm:translate-y-2 md:-rotate-[2deg] lg:translate-y-2 lg:-rotate-[4.5deg]">
                <HeroMenuDemo />
              </div>
            </HeroVisualMotion>
          </div>

          <p className="sr-only">Live demo · sample dishes and prices</p>
        </div>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------- problem */

function Problem() {
  const highlights = [
    {
      title: 'Less back-and-forth',
      sub: 'More hospitality.',
      icon: 'M13 2 4.5 13H11l-1 9 9.5-12H13l0-8Z',
    },
    {
      title: 'Faster operations',
      sub: 'Happier guests.',
      icon: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
    },
    {
      title: 'A smoother workflow',
      sub: 'A stronger business.',
      icon: 'M5 20v-5M10 20v-8M15 20v-11M20 20v-14M4 11l5-3 4 2 7-6m0 0h-4m4 0v4',
    },
  ];

  const items = [
    {
      title: 'The menu is on paper',
      body: 'A price changes or a dish runs out — the printed menu is already wrong.',
      detail: 'A menu that cannot keep up.',
      icon: 'M6 3h9l3 3v15H6V3Zm8 0v5h4M9 12h6M9 16h4',
    },
    {
      title: 'Orders are carried, not sent',
      body: 'Table, pad, pass. Every hand-off can lose a number or a note.',
      detail: 'One more hand-off. One more chance to miss.',
      icon: 'M4 7h11m-3-3 3 3-3 3M20 17H9m3-3-3 3 3 3',
    },
    {
      title: 'The bill comes last',
      body: 'The guest waits, the server walks, the table sits finished.',
      detail: 'A good meal, followed by a wait.',
      icon: 'M12 8v4l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
    },
  ];

  return (
    <section
      id="why"
      aria-labelledby="problem-heading"
      className="relative overflow-hidden bg-ink py-16 text-cream sm:py-22 lg:py-26"
    >
      {/* Ultra-soft centered warm cream radial wash fading cleanly to #FBF8F2
          well before section boundaries — no clipped edge circles or seams. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute inset-x-0 top-1/2 h-[540px] -translate-y-1/2 bg-[radial-gradient(ellipse_62%_55%_at_50%_50%,rgba(241,231,214,0.58)_0%,rgba(251,248,242,0)_76%)]" />
      </div>

      {/* Subtle corner botanical sprigs kept soft so the flow stays uninterrupted */}
      <WhyCornerSprig className="botanical-sway-slow pointer-events-none absolute -right-6 top-8 z-0 hidden h-28 w-auto -rotate-[125deg] opacity-35 md:block lg:-right-4 lg:h-32 lg:opacity-45" />
      <WhyCornerSprig className="botanical-sway pointer-events-none absolute bottom-4 -left-8 z-0 hidden h-28 w-auto rotate-[8deg] opacity-35 md:block lg:-left-6 lg:h-32 lg:opacity-45" />

      <div className="relative z-10 mx-auto max-w-[1260px] px-4 sm:px-6 lg:px-8">
        <div className="grid gap-8 sm:gap-10 md:grid-cols-2 md:items-center lg:grid-cols-[minmax(0,0.94fr)_minmax(0,0.82fr)_minmax(0,1.24fr)] lg:gap-5 xl:gap-8">
          {/* Left column: badge, bold two-line title, 3 benefit rows, CTA */}
          <div className="min-w-0">
            <Eyebrow>Why it exists</Eyebrow>

            <h2
              id="problem-heading"
              className="display mt-4 text-[clamp(1.9rem,6.5vw,2.55rem)] font-bold leading-[1.08] tracking-[-0.03em] text-[#172B23] sm:mt-5 lg:text-[clamp(2rem,2.7vw,3.05rem)]"
              data-reveal
            >
              Service is not slow.
              <br />
              The <span className="text-[#E87516]">hand-offs</span> are.
            </h2>

            <p
              className="mt-3.5 max-w-[36ch] text-[14.5px] leading-[1.62] text-[#4F5951] sm:mt-4 sm:text-[15px]"
              data-reveal
            >
              A busy restaurant has enough moving parts. Your menu, orders and bills shouldn’t add
              to them.
            </p>

            <ul className="mt-6 space-y-3.5 sm:mt-7 sm:space-y-4" data-reveal>
              {highlights.map((h) => (
                <li key={h.title} className="flex items-center gap-3.5">
                  <span
                    aria-hidden="true"
                    className="grid size-10 shrink-0 place-items-center rounded-full border border-[#F2DEC5] bg-[#FFF1E3] text-[#C95D0A] sm:size-11"
                  >
                    <svg
                      viewBox="0 0 24 24"
                      width="18"
                      height="18"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.9"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d={h.icon} />
                    </svg>
                  </span>
                  <div className="min-w-0">
                    <p className="text-[14px] font-bold leading-snug text-[#172B23] sm:text-[14.5px]">{h.title}</p>
                    <p className="text-[12.5px] leading-snug text-[#4F5951] sm:text-[13px]">{h.sub}</p>
                  </div>
                </li>
              ))}
            </ul>

            <div className="mt-7 sm:mt-8" data-reveal>
              <Link
                href="/#product"
                className="group inline-flex h-12 w-full items-center justify-center gap-2.5 rounded-full border border-[#DFD1BE] bg-white px-7 text-[14px] font-semibold text-[#172B23] shadow-[0_6px_18px_-10px_rgba(23,43,35,0.16)] transition-[background-color,border-color,transform] duration-200 hover:-translate-y-0.5 hover:border-[#E87516]/60 hover:bg-[#FFF9F2] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#E87516] motion-reduce:transition-none motion-reduce:hover:translate-y-0 sm:w-auto"
              >
                Explore the solutions
                <span
                  aria-hidden="true"
                  className="text-[#E87516] transition-transform duration-300 group-hover:translate-x-0.5 motion-reduce:transition-none"
                >
                  →
                </span>
              </Link>
            </div>
          </div>

          {/* Center column: custom thoughtful AutoDine chef illustration */}
          <div className="relative flex justify-center lg:px-1" data-reveal>
            <Image
              src="/img/why-chef-illustration.webp"
              alt="Restaurant staff thinking about paper menus, manual orders, and waiting for the bill"
              width={562}
              height={637}
              sizes="(min-width: 1280px) 365px, (min-width: 1024px) 270px, (min-width: 768px) 320px, 240px"
              className="h-auto w-[228px] select-none sm:w-[270px] md:w-[310px] lg:w-full lg:max-w-[365px]"
            />
          </div>

          {/* Right column: 3 crisp white expandable problem cards */}
          <ol className="grid min-w-0 gap-3.5 sm:gap-4 md:col-span-2 lg:col-span-1" data-stagger>
            {items.map((item, index) => (
              <li
                key={item.title}
                className="rounded-[22px] border border-[#ECE2D4] bg-white shadow-[0_8px_24px_-14px_rgba(62,46,28,0.1)] motion-safe:transition-[transform,box-shadow,border-color] motion-safe:duration-300 motion-safe:hover:-translate-y-0.5 motion-safe:hover:border-[#DFCFB9] motion-safe:hover:shadow-[0_18px_36px_-18px_rgba(62,46,28,0.15)]"
              >
                <details open className="group/card p-4 sm:p-5 lg:p-4 xl:p-6">
                  <summary className="flex cursor-pointer list-none items-start gap-3 sm:gap-4 lg:gap-3 xl:gap-4 [&::-webkit-details-marker]:hidden">
                    <span
                      className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-[#FFF1E3] text-[#E87516] sm:size-12 sm:rounded-[14px] lg:size-10 xl:size-12"
                      aria-hidden="true"
                    >
                      <svg
                        width="20"
                        height="20"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.9"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d={item.icon} />
                      </svg>
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2.5">
                        <h3 className="text-[16px] font-bold leading-snug tracking-[-0.015em] text-[#172B23] sm:text-[18px] lg:text-[16px] xl:text-[18.5px]">
                          {item.title}
                        </h3>
                        <span
                          aria-hidden="true"
                          className="flex shrink-0 items-center gap-1.5 pt-0.5 sm:gap-2"
                        >
                          <span className="text-[13px] font-bold tabular-nums text-[#E87516] sm:text-[14px]">
                            {String(index + 1).padStart(2, '0')}
                          </span>
                          <svg
                            viewBox="0 0 16 16"
                            width="15"
                            height="15"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.8"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            className="-rotate-90 text-[#4F5951] transition-transform duration-200 group-open/card:rotate-0"
                          >
                            <path d="m4 6 4 4 4-4" />
                          </svg>
                        </span>
                      </div>
                      <p className="mt-1.5 text-[13px] leading-[1.52] text-[#4F5951] sm:text-[13.5px] lg:text-[12.8px] xl:text-[13.5px]">
                        {item.body}
                      </p>
                    </div>
                  </summary>

                  <div className="mt-3.5 flex items-center gap-2.5 rounded-[12px] border border-[#EFE6D8] bg-[#FBF8F2] px-3.5 py-2.5 sm:mt-4 sm:gap-3 sm:px-4 sm:py-3">
                    <span
                      aria-hidden="true"
                      className="grid size-5 shrink-0 place-items-center rounded-full bg-[#1C5C3D] text-white"
                    >
                      <svg
                        viewBox="0 0 12 12"
                        width="10"
                        height="10"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.1"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="m2.5 6.2 2.2 2.2 4.8-4.8" />
                      </svg>
                    </span>
                    <p className="text-[12.5px] font-medium leading-snug text-[#172B23] sm:text-[13px]">
                      {item.detail}
                    </p>
                  </div>
                </details>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------- screens */

function Screens() {
  const panels = [
    {
      kicker: 'Guest menu',
      title: 'A menu they’ll love, right on their phone.',
      icon: (
        <>
          <rect x="3" y="3" width="7" height="7" rx="2" />
          <rect x="14" y="3" width="7" height="7" rx="2" />
          <rect x="3" y="14" width="7" height="7" rx="2" />
          <path d="M14 17.5h7M17.5 14v7" />
        </>
      ),
    },
    {
      kicker: 'Kitchen board',
      title: 'Every order, clearly in view.',
      icon: (
        <>
          <path d="M6.5 16.5h11V13a4.2 4.2 0 0 0-.9-8.2A4.6 4.6 0 0 0 7.4 4.8 4.2 4.2 0 0 0 6.5 13v3.5Z" />
          <path d="M6.5 20h11" />
        </>
      ),
    },
    {
      kicker: 'Counter bill',
      title: 'Keep billed and paid separate.',
      icon: (
        <>
          <path d="M6 3v18l3-2 3 2 3-2 3 2V3l-3 2-3-2-3 2-3-2Z" />
          <path d="M9.5 9h5M9.5 13h5" />
        </>
      ),
    },
  ];
  return (
    <section id="screens" aria-labelledby="screens-heading" className="screens-band relative scroll-mt-20 overflow-x-clip bg-ink py-16 text-cream sm:py-22 lg:py-26">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute inset-x-0 top-1/2 h-[560px] -translate-y-1/2 bg-[radial-gradient(ellipse_68%_56%_at_50%_50%,rgba(241,231,214,0.52)_0%,rgba(251,248,242,0)_76%)]" />
        <Sprig className="absolute -right-6 top-10 hidden h-36 w-auto rotate-[126deg] text-brass opacity-[0.1] lg:block" weight={1.1} />
        <Sprig className="absolute bottom-6 left-2 hidden h-40 w-auto rotate-[14deg] text-brass opacity-[0.09] lg:block" weight={1.1} />
      </div>

      <div className="relative mx-auto max-w-[1260px] px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-[54rem] text-center">
          <Eyebrow>The screens</Eyebrow>
          <h2 id="screens-heading" className="display mt-4 text-[clamp(1.85rem,6vw,3.35rem)] leading-[1.06] sm:mt-5" data-reveal>
            Three screens, in <em className="font-normal italic text-brass">service order.</em>
          </h2>
        </div>

        <div className="mx-auto mt-10 grid max-w-[420px] gap-5 sm:gap-6 md:max-w-none md:grid-cols-2 lg:mt-16 lg:grid-cols-3" data-screen-gallery>
          {panels.map((panel, index) => (
            <article
              key={panel.kicker}
              data-screen-card
              data-tour-panel
              className={`group relative flex min-w-0 flex-col rounded-[24px] border p-4 shadow-[0_8px_24px_-14px_rgba(62,46,28,0.1)] motion-safe:transition-[transform,box-shadow,border-color] motion-safe:duration-300 motion-safe:hover:-translate-y-1 motion-safe:hover:border-brass/40 motion-safe:hover:shadow-[0_24px_44px_-24px_rgba(62,46,28,0.18)] sm:p-5 ${
                index === 1
                  ? 'border-[#E87516]/35 bg-[linear-gradient(170deg,#FFFFFF_0%,#FAF2E6_100%)] shadow-[0_18px_38px_-22px_rgba(232,117,22,0.22)] lg:-mt-5'
                  : 'border-[var(--screens-line)] bg-[var(--screens-card)]'
              } ${index === 2 ? 'md:col-span-2 md:mx-auto md:w-full md:max-w-[400px] lg:col-span-1 lg:max-w-none' : ''}`}
            >
              <span aria-hidden="true" className="mb-4 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--screens-tile)] text-brass-strong">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
                  {panel.icon}
                </svg>
              </span>

              <div data-screen-frame className="relative flex-1 rounded-[20px] bg-[var(--screens-surface)] p-4 shadow-[inset_0_0_0_1px_var(--screens-line)]" aria-hidden="true">
                {index === 0 ? (
                  <>
                    <p className="text-[13px] font-semibold tracking-[-0.01em]">The Urban Table</p>
                    <p className="mt-0.5 text-[11px] text-mute">Table 05</p>
                    <div className="mt-3.5 space-y-2">
                      {[
                        { name: 'Butter Chicken', price: 369, image: 'butter-chicken' },
                        { name: 'Paneer Tikka', price: 249, image: 'paneer-tikka' },
                      ].map(dish => (
                        <div key={dish.name} className="flex items-center gap-3 rounded-xl bg-[var(--screens-card)] px-2.5 py-2">
                          <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg">
                            <Image src={`/img/dishes/${dish.image}.jpg`} alt="" fill sizes="40px" className="object-cover" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[11.5px] font-medium">{dish.name}</p>
                            <p className="mt-0.5 text-[10.5px] text-mute">₹{dish.price}</p>
                          </div>
                          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-brass text-[13px] font-semibold leading-none text-white">+</span>
                        </div>
                      ))}
                    </div>
                  </>
                ) : index === 1 ? (
                  <>
                    <p className="flex items-center gap-1.5 text-[9px] font-semibold uppercase tracking-[0.12em] text-brass-strong">
                      <span className="h-1.5 w-1.5 rounded-full bg-brass" />Live kitchen
                    </p>
                    <div className="mt-2 flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-[17px] font-semibold leading-tight tracking-[-0.02em]">Order #1047</p>
                        <p className="mt-0.5 text-[10.5px] text-mute">Table 05 · 2 items</p>
                      </div>
                      <span className="shrink-0 rounded-full bg-brass px-2.5 py-1 text-[10px] font-semibold text-white">2 min</span>
                    </div>
                    <div className="mt-3 flex items-center gap-3 rounded-xl bg-[var(--screens-card)] px-2.5 py-2">
                      <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg">
                        <Image src="/img/dishes/butter-chicken.jpg" alt="" fill sizes="40px" className="object-cover" />
                      </div>
                      <div className="min-w-0 text-[11.5px] font-medium leading-snug">
                        <p>Butter Chicken</p>
                        <p className="text-mute">Naan</p>
                      </div>
                    </div>
                    <div className="mt-4">
                      <div className="flex items-center">
                        {[0, 1, 2].map(step => (
                          <div key={step} className="flex flex-1 items-center last:flex-none">
                            <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${step < 2 ? 'bg-brass' : 'bg-[var(--screens-track)] ring-1 ring-inset ring-[var(--screens-line)]'}`} />
                            {step < 2 ? <span className="mx-1 h-0.5 flex-1 rounded-full bg-brass/60" /> : null}
                          </div>
                        ))}
                      </div>
                      <div className="mt-2 flex justify-between text-[9.5px] text-mute">
                        <span>Received</span>
                        <span className="text-brass-strong">Preparing</span>
                        <span>Ready</span>
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <p className="text-[13px] font-semibold tracking-[-0.01em]">At the counter</p>
                    <p className="mt-0.5 text-[11px] text-mute">Order #1047 · Table 05</p>
                    <div className="mt-3.5 space-y-2 text-[11.5px]">
                      <div className="flex justify-between gap-2"><span>Butter Chicken</span><span className="tabular-nums">₹369</span></div>
                      <div className="flex justify-between gap-2"><span>Paneer Tikka</span><span className="tabular-nums">₹249</span></div>
                      <div className="flex justify-between gap-2 border-t border-[var(--screens-line)] pt-2 font-semibold"><span>Total</span><span className="tabular-nums">₹618</span></div>
                    </div>
                    <div className="mt-3 space-y-1.5 rounded-xl bg-[var(--screens-card)] px-2.5 py-2 text-[10.5px]">
                      <div className="flex justify-between gap-2"><span className="text-mute">Recorded as paid</span><span className="tabular-nums">₹0</span></div>
                      <div className="flex justify-between gap-2 font-semibold text-brass-strong"><span>Outstanding</span><span className="tabular-nums">₹618</span></div>
                    </div>
                  </>
                )}
              </div>

              <div className="mt-4 flex items-start justify-between gap-3 px-1 pb-1">
                <div className="min-w-0">
                  <h3 className="text-[13.5px] font-semibold tracking-[-0.01em]">
                    {String(index + 1).padStart(2, '0')} / {panel.kicker}
                  </h3>
                  <p className="mt-1 text-[13px] leading-relaxed text-mute">{panel.title}</p>
                </div>
                <span aria-hidden="true" className="mt-0.5 shrink-0 text-[15px] text-brass-strong motion-safe:transition-transform motion-safe:duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 motion-reduce:transition-none">↗</span>
              </div>
            </article>
          ))}
        </div>
        <div className="mt-10 flex justify-center">
          <AuthHandoffLink href="/signup" className="group inline-flex min-h-12 items-center justify-center gap-2.5 rounded-full bg-brass px-7 py-3 text-[14px] font-semibold text-white shadow-[0_14px_28px_-12px_rgba(232,117,22,0.55)] motion-safe:transition-[transform,background-color] motion-safe:duration-200 motion-safe:hover:-translate-y-0.5 motion-safe:hover:bg-brass-strong focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brass">
            Set up your restaurant <span aria-hidden="true" className="transition-transform duration-300 group-hover:translate-x-0.5 motion-reduce:transition-none">→</span>
          </AuthHandoffLink>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------- features */

function Features() {
  return (
    <section id="product" aria-labelledby="features-heading" className="relative scroll-mt-20 overflow-x-clip bg-ink py-16 sm:py-22 lg:py-26">
      <div className="mx-auto max-w-[1260px] px-4 sm:px-6 lg:px-8">
        <div data-draw aria-hidden="true" className="mb-10 h-px origin-left bg-gradient-to-r from-[#ECE2D4] via-[#E87516]/25 to-transparent sm:mb-12" />
        <div className="grid gap-8 sm:gap-10 lg:grid-cols-[minmax(0,0.78fr)_minmax(0,1.22fr)] lg:items-center lg:gap-14 xl:gap-16">
          <div className="flex min-w-0 flex-col md:flex-row md:items-end md:justify-between md:gap-6 lg:block">
            <div className="min-w-0">
              <Eyebrow>Built around service</Eyebrow>
              <h2 id="features-heading" className="display mt-4 max-w-[16ch] text-[clamp(1.9rem,6vw,2.75rem)] leading-[1.06] text-[#172B23] sm:mt-5 lg:mt-6 lg:text-[clamp(2.25rem,3.4vw,3.25rem)]" data-reveal>
                Less to pass around.<br />
                <span className="text-[#E87516]">More time for the <em className="font-normal italic">room.</em></span>
              </h2>
              <div data-rule className="rule-draw mt-5 h-px w-16 sm:mt-6" aria-hidden="true" />
            </div>
            <Link href="/#screens" className="mt-6 inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-2.5 rounded-full border border-[#DFD1BE] bg-white px-6 text-[13.5px] font-semibold text-[#172B23] shadow-[0_4px_12px_-8px_rgba(23,43,35,0.14)] transition-colors hover:border-[#E87516]/60 hover:bg-[#FFF9F2] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brass sm:w-auto md:mt-0 lg:mt-8">
              Explore the screens <span aria-hidden="true" className="text-brass">→</span>
            </Link>
          </div>

          <ul className="grid min-w-0 gap-4 sm:grid-cols-2 sm:gap-5" data-stagger>
            {FEATURES.map((feature, index) => {
              const featured = index === 1;
              return (
                <li
                  key={feature.role}
                  data-product-benefit
                  className={`group relative flex h-full min-w-0 flex-col overflow-hidden rounded-[22px] border p-5 motion-safe:transition-[transform,box-shadow,border-color] motion-safe:duration-300 motion-safe:hover:-translate-y-1 sm:p-6 ${
                    featured
                      ? 'border-[#E87516]/35 bg-[linear-gradient(180deg,#FFFFFF_0%,#FAF3E7_100%)] text-[#172B23] shadow-[0_14px_34px_-22px_rgba(232,117,22,0.28)] motion-safe:hover:border-[#E87516]/55 motion-safe:hover:shadow-[0_22px_42px_-24px_rgba(232,117,22,0.32)]'
                      : 'border-[#ECE2D4] bg-white text-[#172B23] shadow-[0_8px_24px_-14px_rgba(62,46,28,0.09)] motion-safe:hover:border-[#E87516]/35 motion-safe:hover:shadow-[0_20px_38px_-22px_rgba(62,46,28,0.16)]'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`absolute inset-x-0 top-0 h-[3px] transition-opacity duration-300 ${
                      featured
                        ? 'bg-gradient-to-r from-[#E87516] via-[#F29B4B] to-[#1C5C3D]/40 opacity-85'
                        : 'bg-[#E87516]/60 opacity-0 group-hover:opacity-100'
                    }`}
                  />
                  <div className="flex items-center justify-between gap-3">
                    <span className={`grid size-11 shrink-0 place-items-center rounded-xl transition-colors duration-300 ${featured ? 'bg-forest text-white shadow-[0_6px_14px_-8px_rgba(28,92,61,0.55)]' : 'bg-[#FFF1E3] text-[#C95D0A] ring-1 ring-[#F4D6B8] group-hover:bg-brass group-hover:text-white group-hover:ring-brass'}`} aria-hidden="true">
                      <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={feature.icon} /></svg>
                    </span>
                    <p className={`text-right text-[10px] font-semibold uppercase tracking-[0.09em] ${featured ? 'text-[#B95308]' : 'text-mute'}`}>{feature.role}</p>
                  </div>
                  <h3 className="display mt-5 text-[19.5px] font-semibold leading-snug tracking-[-0.02em] text-[#172B23] sm:text-[21px]">{feature.title}</h3>
                  <p className="mt-2.5 text-[13.5px] leading-[1.65] text-mute">{feature.body}</p>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------- pricing */

function Pricing() {
  return (
    <section id="pricing" aria-labelledby="pricing-heading" className="relative bg-ink py-16 sm:py-22 lg:py-26">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute inset-x-0 top-1/2 h-[540px] -translate-y-1/2 bg-[radial-gradient(ellipse_70%_58%_at_50%_50%,rgba(242,232,216,0.48)_0%,rgba(251,248,242,0)_75%)]" />
      </div>
      <div className="relative mx-auto max-w-[1260px] px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-[46ch] text-center lg:mx-0 lg:text-left">
          <Eyebrow>Simple &amp; transparent</Eyebrow>
          <h2 id="pricing-heading" className="display mt-4 text-[clamp(1.9rem,6vw,3.35rem)] leading-[1.06] text-[#172B23] sm:mt-5" data-reveal>
            Start with what you <em className="font-normal italic text-brass">need.</em>
          </h2>
          <div data-rule className="rule-draw mx-auto mt-5 h-px w-16 sm:mt-6 lg:mx-0" aria-hidden="true" />
        </div>

        <div className="mx-auto mt-10 grid max-w-[440px] gap-7 sm:mt-12 md:max-w-none md:grid-cols-2 md:gap-6 lg:grid-cols-3" data-pricing-grid>
          {PLANS.map((plan, index) => (
            <article
              key={plan.id}
              data-pricing-card
              className={`public-card relative flex min-w-0 flex-col rounded-[24px] border bg-white p-6 transition-[border-color,box-shadow,transform] duration-300 hover:-translate-y-1 sm:p-7 ${
                plan.recommended
                  ? 'border-[#E87516]/65 shadow-[0_22px_50px_-30px_rgba(232,117,22,0.42)] ring-1 ring-[#E87516]/15'
                  : 'border-[#ECE2D4] shadow-[0_8px_24px_-14px_rgba(62,46,28,0.1)] hover:border-[#DFCFB9] hover:shadow-[0_20px_40px_-24px_rgba(62,46,28,0.18)]'
              } ${index === 2 ? 'md:col-span-2 md:mx-auto md:w-full md:max-w-[420px] lg:col-span-1 lg:max-w-none' : ''}`}
            >
              {plan.recommended ? (
                <span className="absolute -top-3 left-6 rounded-full bg-brass px-3.5 py-1 text-[9.5px] font-bold uppercase tracking-[0.14em] text-white shadow-[0_8px_18px_-10px_rgba(232,117,22,0.8)]">
                  Most popular
                </span>
              ) : null}
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="display text-[23px] italic leading-none text-[#172B23]">{plan.name}</h3>
                <span aria-hidden="true" className="text-[12.5px] font-semibold tabular-nums text-brass/70">0{index + 1}</span>
              </div>

              <p className="mt-6 flex items-baseline gap-1.5">
                <span className="display tnum text-[40px] font-bold leading-none tracking-[-0.03em] text-[#172B23] sm:text-[46px]">{inr(plan.price)}</span>
                <span className="text-[12.5px] text-mute-dim">/month</span>
              </p>

              <div className="mt-5 h-px bg-[#EFE6D8]" aria-hidden="true" />

              <ul className="mt-5 flex-1 space-y-2.5 text-[13px] text-mute">
                {capabilitiesFor(plan.id).map((capability) => (
                  <li key={capability.id} className="flex items-start gap-2.5">
                    <Tick />
                    {capability.label}
                  </li>
                ))}
              </ul>

              <Link
                href={`/pricing#plan-${plan.id}`}
                className={`mt-7 inline-flex h-11 items-center justify-center rounded-full text-[13px] font-semibold transition-colors duration-300 focus-visible:outline-2 focus-visible:outline-offset-4 ${
                  plan.recommended
                    ? 'bg-brass text-white shadow-[0_10px_20px_-10px_rgba(232,117,22,0.75)] hover:bg-brass-strong focus-visible:outline-brass'
                    : 'border border-[#DFD1BE] bg-[#FBF8F2] text-[#172B23] hover:border-[#E87516]/60 hover:bg-[#FFF1E3] focus-visible:outline-brass'
                }`}
              >
                See {plan.name}
              </Link>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- close */

function Close() {
  return (
    <footer
      className="relative overflow-x-clip bg-[linear-gradient(180deg,#FBF8F2_0%,#F8F2E7_34%,#F2E9D9_72%,#ECE1CE_100%)] text-[#172B23]"
      aria-labelledby="close-heading"
    >
      <div className="relative isolate overflow-hidden" data-close>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_55%_52%_at_50%_46%,rgba(232,117,22,0.06)_0%,transparent_72%)]"
        />
        <CornerGarden className="bottom-4 left-4 hidden opacity-35 lg:block" tone="text-forest" flip />

        <div className="mx-auto max-w-[1260px] px-4 pb-18 pt-14 text-center sm:px-6 sm:pb-20 sm:pt-18 lg:px-8 lg:pb-20 lg:pt-20">
          <h2 id="close-heading" data-reveal className="display mx-auto max-w-[20ch] text-[clamp(2rem,7vw,3.6rem)] leading-[1.06] text-[#172B23]">
            Give your next service a <em className="font-normal italic text-[#E87516]">clearer flow.</em>
          </h2>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:mt-9 sm:flex-row sm:flex-wrap" data-reveal>
            <AuthHandoffLink
              href="/signup"
              className="inline-flex h-12 w-full max-w-[280px] items-center justify-center gap-2 rounded-full bg-brass px-7 text-[14px] font-semibold text-white shadow-[0_14px_28px_-14px_rgba(232,117,22,0.72)] transition-[background-color,transform] duration-300 hover:-translate-y-0.5 hover:bg-brass-strong focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brass motion-reduce:transition-none motion-reduce:hover:translate-y-0 sm:w-auto sm:max-w-none"
            >
              Start {TRIAL_DAYS}-day trial <span aria-hidden="true">→</span>
            </AuthHandoffLink>
            <Link
              href="/pricing"
              className="inline-flex h-12 w-full max-w-[280px] items-center justify-center rounded-full border border-[#DFD1BE] bg-white/85 px-7 text-[14px] font-semibold text-[#172B23] transition-colors hover:border-[#E87516]/60 hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brass sm:w-auto sm:max-w-none"
            >
              See pricing
            </Link>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-[1260px] px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-7 border-t border-[#E2D5C0]/80 py-7 sm:py-8 md:flex-row md:items-start md:justify-between md:gap-10">
          <div className="min-w-0">
            <BrandLockup variant="stacked" height={64} className="sm:hidden" />
            <BrandLockup variant="stacked" height={80} className="hidden sm:block" />
            <p className="mt-3 max-w-[44ch] text-[12px] leading-relaxed text-mute-dim">
              {SITE_CONTACT.line} ·{' '}
              <a href={`mailto:${SITE_CONTACT.email}`} className="break-all rounded-sm underline decoration-[#C9B79C] underline-offset-2 transition-colors hover:text-brass-strong focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brass sm:break-normal">
                {SITE_CONTACT.email}
              </a>
            </p>
          </div>

          <nav
            aria-label="Footer"
            className="grid grid-cols-2 gap-x-8 gap-y-5 text-[13px] text-mute sm:grid-cols-3 sm:gap-x-10 sm:text-[12.5px] lg:gap-x-14"
          >
            <div>
              <p className="m-0 text-[11px] font-semibold uppercase tracking-[0.09em] text-[#172B23]/65 sm:mb-2">
                Product
              </p>
              <ul className="m-0 flex list-none flex-col p-0 sm:gap-1">
                <li>
                  <Link href="/pricing#questions" className={FOOTER_LINK}>How billing works</Link>
                </li>
                <li>
                  <Link href="/pricing" className={FOOTER_LINK}>Pricing</Link>
                </li>
              </ul>
            </div>

            <div>
              <p className="m-0 text-[11px] font-semibold uppercase tracking-[0.09em] text-[#172B23]/65 sm:mb-2">
                Account
              </p>
              <ul className="m-0 flex list-none flex-col p-0 sm:gap-1">
                <li>
                  <Link href="/login" prefetch={false} className={FOOTER_LINK}>Sign in</Link>
                </li>
                <li>
                  <AuthHandoffLink href="/signup" className={FOOTER_LINK}>Create account</AuthHandoffLink>
                </li>
              </ul>
            </div>

            <div className="col-span-2 sm:col-span-1">
              <p className="m-0 text-[11px] font-semibold uppercase tracking-[0.09em] text-[#172B23]/65 sm:mb-2">
                Legal
              </p>
              <ul className="m-0 grid list-none grid-cols-2 gap-x-8 p-0 sm:flex sm:flex-col sm:gap-1">
                <li>
                  <Link href="/privacy" className={FOOTER_LINK}>Privacy</Link>
                </li>
                <li>
                  <Link href="/terms" className={FOOTER_LINK}>Terms</Link>
                </li>
              </ul>
            </div>
          </nav>
        </div>

        <div className="border-t border-[#E2D5C0]/65 py-4 sm:py-5">
          <p className="m-0 text-[12px] text-mute-dim">© 2026 AutoDine</p>
        </div>
      </div>
    </footer>
  );
}

import Image from 'next/image';
import Link from 'next/link';
import { PLANS, capabilitiesFor } from '@/lib/plans';
import { inr } from '@/lib/demo-data';
import { SiteMotion } from '@/components/SiteMotion';
import { SectionRail } from '@/components/marketing/SectionRail';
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
      className={`flex items-center gap-3 text-[10.5px] font-semibold uppercase tracking-[0.22em] ${
        tone === 'dark' ? 'text-forest' : 'text-white'
      }`}
    >
      <span aria-hidden="true" className="h-px w-8 bg-brass" />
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
      className="relative isolate -mt-[66px] overflow-hidden border-b border-[#EAE0D0] bg-[#FAF5EC] sm:-mt-[74px] lg:-mt-[78px]"
    >
      {/* Full-bleed dreamy bokeh café interior photo fading seamlessly into
          warm cream on the left and deep forest foliage on the far right. */}
      <div className="pointer-events-none absolute inset-0 -z-20">
        <Image
          src="/img/hero-cafe-bg.jpg"
          alt=""
          fill
          priority
          sizes="100vw"
          className="object-cover object-[64%_42%]"
        />
        {/* Clean warm cream wash across the left copy area on laptop/desktop */}
        <div className="hidden absolute inset-0 bg-[linear-gradient(96deg,#FAF5EC_0%,#FAF5EC_31%,rgba(250,245,236,0.92)_42%,rgba(250,245,236,0.22)_57%,rgba(250,245,236,0)_73%)] lg:block" />
        {/* Dedicated mobile/tablet vertical readability veil so copy stays crisp over sunlit café bokeh */}
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(250,245,236,0.96)_0%,rgba(250,245,236,0.9)_44%,rgba(250,245,236,0.52)_72%,rgba(250,245,236,0.24)_100%)] lg:hidden" />
        {/* Deep organic forest-green sweeping backdrop hugging the far right
            behind the top nav pills and tilted smartphone. */}
        <div className="absolute -right-[14%] -top-[22%] hidden h-[142%] w-[36%] rounded-[54%_0_0_46%] bg-[radial-gradient(110%_90%_at_75%_38%,#194d3b_0%,#0f3327_58%,#0b251c_100%)] opacity-95 lg:block" />
        {/* Subtle bottom sweeping teal-green hill peeking beside the phone base */}
        <div className="absolute -bottom-24 right-[18%] hidden h-44 w-72 rotate-[-8deg] rounded-[55%_45%_0_0] bg-[#16493d] lg:block xl:right-[22%]" />
        {/* Soft warm sage-cream accent peeking in the extreme bottom-right corner */}
        <div className="absolute -bottom-12 -right-8 hidden h-36 w-28 rotate-[18deg] rounded-tl-[60px] bg-[#ede4d1]/95 lg:block" />
      </div>

      {/* Charming bottom-left illustrated robin perched right on the hero floor */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-2 left-2 z-10 hidden w-[82px] md:block lg:w-[96px] xl:left-4 xl:w-[116px]"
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

      <div className="relative mx-auto grid max-w-[1260px] gap-8 px-4 pb-0 pt-24 sm:gap-10 sm:px-6 sm:pt-28 md:pt-32 lg:min-h-[660px] lg:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)] lg:items-center lg:gap-6 lg:px-8 lg:pt-28 xl:min-h-[710px]">
        {/* Left column — centered editorial on tablet portrait, bold left stack on desktop */}
        <div className="relative z-10 mx-auto max-w-[36rem] text-center md:max-w-[40rem] lg:mx-0 lg:max-w-[38rem] lg:pb-24 lg:pl-4 lg:text-left xl:pb-20 xl:pl-6">
          <h1
            id="hero-heading"
            className="display text-[clamp(2.2rem,9.2vw,3.35rem)] font-extrabold leading-[1.03] tracking-[-0.035em] text-[#0C2B25] sm:text-[clamp(3rem,6.4vw,4.15rem)] lg:text-[clamp(3.35rem,4.9vw,4.9rem)]"
          >
            <span className="block overflow-hidden pb-[0.04em]">
              <span className="block" data-line>Every table,</span>
            </span>
            <span className="block overflow-hidden pb-[0.04em]">
              <span className="block" data-line>one seamless</span>
            </span>
            <span className="block overflow-hidden pb-[0.08em]">
              <span className="block text-[var(--p-accent-ink)]" data-line>experience.</span>
            </span>
          </h1>

          <p
            className="mx-auto mt-5 max-w-[34ch] text-pretty text-[15.5px] font-medium leading-[1.52] text-[#1D352E] sm:mt-6 sm:text-[18px] lg:mx-0 lg:max-w-[36ch] lg:text-[19.5px]"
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
              className="group inline-flex min-h-[50px] items-center justify-center gap-2.5 rounded-full bg-[#C2410C] px-7 text-[14.5px] font-semibold text-white shadow-[0_14px_28px_-10px_rgba(194,65,12,0.58)] transition-[background-color,transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:bg-[#A33F0E] hover:shadow-[0_18px_32px_-10px_rgba(163,63,14,0.62)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#C2410C] motion-reduce:transition-none motion-reduce:hover:translate-y-0 sm:min-h-[54px] sm:px-8 sm:text-[15px]"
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
              className="group inline-flex min-h-[50px] items-center justify-center gap-3 rounded-full border border-[#123D31]/35 bg-[#FAF5EC]/80 px-6 text-[14.5px] font-semibold text-[#123D31] backdrop-blur-xs transition-colors duration-200 hover:border-[#123D31]/65 hover:bg-[#FAF5EC] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-forest sm:min-h-[54px] sm:px-7 sm:text-[15px]"
            >
              <span
                aria-hidden="true"
                className="grid size-6 shrink-0 place-items-center rounded-full bg-[#123D31] text-white transition-transform duration-200 group-hover:scale-105 motion-reduce:transition-none"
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
          className="relative z-10 mx-auto w-full max-w-[296px] self-end pt-1 sm:max-w-[348px] md:max-w-[368px] lg:mx-0 lg:ml-auto lg:mr-6 lg:max-w-[368px] lg:pt-8 xl:mr-12 xl:max-w-[400px]"
          data-hero-step
        >
          <div data-hero-visual className="relative">
            {/* Lush olive-green botanical stem emerging along the right edge of the phone */}
            <HeroLeafBranch className="botanical-sway pointer-events-none absolute -right-11 bottom-3 -z-10 hidden h-[280px] w-auto md:block lg:-right-14 lg:bottom-6 lg:h-[340px] xl:-right-16 xl:h-[370px]" />

            <HeroVisualMotion className="relative">
              <div className="origin-bottom translate-y-3 rotate-0 pb-2 sm:translate-y-4 md:-rotate-[2.5deg] lg:translate-y-5 lg:-rotate-[5.5deg] xl:translate-y-6">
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
      className="relative overflow-hidden border-t border-ink-line bg-ink py-14 text-cream sm:py-20 lg:py-24"
    >
      {/* Soft warm peach background circles & faint decorative cloche */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -top-24 right-[22%] size-44 rounded-full bg-[#f5e6d2]/75" />
        <div className="absolute -bottom-28 -left-12 size-64 rounded-full bg-[#f6e8d5]/80" />
        <div className="absolute -bottom-24 left-[17%] size-44 rounded-full bg-[#f7ecdc]/75" />
        <div className="absolute -bottom-20 -right-12 size-56 rounded-full bg-[#f6e7d3]/75" />
        <svg
          viewBox="0 0 140 80"
          fill="none"
          className="absolute -bottom-1 right-[9%] hidden h-16 w-auto text-[#e7d6be] lg:block"
        >
          <circle cx="70" cy="14" r="5" stroke="currentColor" strokeWidth="2.5" />
          <path d="M22 66c4-28 24-47 48-47s44 19 48 47" stroke="currentColor" strokeWidth="2.5" />
          <path d="M12 68h116" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        </svg>
      </div>

      {/* Corner botanical olive-green sprigs behind content layer */}
      <WhyCornerSprig className="botanical-sway-slow pointer-events-none absolute -right-6 top-2 z-0 hidden h-28 w-auto -rotate-[125deg] opacity-75 md:block lg:-right-4 lg:h-36 lg:opacity-90 xl:h-40" />
      <WhyCornerSprig className="botanical-sway pointer-events-none absolute -bottom-8 -left-8 z-0 hidden h-32 w-auto rotate-[8deg] opacity-75 md:block lg:-bottom-6 lg:-left-6 lg:h-40 lg:opacity-90 xl:h-44" />
      <WhyCornerSprig className="botanical-sway-slow pointer-events-none absolute -bottom-8 -right-4 z-0 hidden h-32 w-auto -rotate-[52deg] opacity-85 lg:block" />

      <div className="relative z-10 mx-auto max-w-[1260px] px-4 sm:px-6 lg:px-8">
        <div className="grid gap-8 sm:gap-10 md:grid-cols-2 md:items-center lg:grid-cols-[minmax(0,0.94fr)_minmax(0,0.82fr)_minmax(0,1.24fr)] lg:gap-5 xl:gap-8">
          {/* Left column: badge, bold two-line title, 3 benefit rows, forest CTA */}
          <div className="min-w-0">
            <p className="inline-flex items-center gap-2 rounded-full bg-[#ECEAD9] px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.13em] text-[#17362D]">
              <svg
                aria-hidden="true"
                viewBox="0 0 20 20"
                width="13"
                height="13"
                fill="#F37820"
              >
                <path d="M10 1.8l2.47 5.01 5.53.8-4 3.9.94 5.51L10 14.42l-4.94 2.6.94-5.51-4-3.9 5.53-.8L10 1.8Z" />
              </svg>
              Why it exists
            </p>

            <h2
              id="problem-heading"
              className="display mt-4 text-[clamp(1.9rem,6.5vw,2.55rem)] font-extrabold leading-[1.09] tracking-[-0.03em] text-[#16382E] sm:mt-5 lg:text-[clamp(2rem,2.7vw,3.05rem)]"
              data-reveal
            >
              Service is not slow.
              <br />
              The <span className="text-[var(--p-accent-ink)]">hand-offs</span> are.
            </h2>

            <p
              className="mt-3.5 max-w-[36ch] text-[14.5px] leading-[1.62] text-[#353732] sm:mt-4 sm:text-[15px]"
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
                    className="grid size-10 shrink-0 place-items-center rounded-full bg-[#ECEEE2] text-[#173B30] sm:size-11"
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
                    <p className="text-[14px] font-bold leading-snug text-[#14251F] sm:text-[14.5px]">{h.title}</p>
                    <p className="text-[12.5px] leading-snug text-[#494A44] sm:text-[13px]">{h.sub}</p>
                  </div>
                </li>
              ))}
            </ul>

            <div className="mt-7 sm:mt-8" data-reveal>
              <Link
                href="/#product"
                className="group inline-flex h-12 w-full items-center justify-center gap-2.5 rounded-full bg-[#1C4235] px-7 text-[14px] font-semibold text-white shadow-[0_14px_26px_-14px_rgba(20,58,45,0.6)] transition-[background-color,transform] duration-200 hover:-translate-y-0.5 hover:bg-[#143328] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-forest motion-reduce:transition-none motion-reduce:hover:translate-y-0 sm:w-auto"
              >
                Explore the solutions
                <span
                  aria-hidden="true"
                  className="transition-transform duration-300 group-hover:translate-x-0.5 motion-reduce:transition-none"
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

          {/* Right column: 3 crisp expandable problem cards — spans neatly across tablet portrait */}
          <ol className="grid min-w-0 gap-3.5 sm:gap-4 md:col-span-2 lg:col-span-1" data-stagger>
            {items.map((item, index) => (
              <li
                key={item.title}
                className="rounded-[20px] border border-[#EFE8DA] bg-[#FFFDF8] shadow-[0_12px_30px_-14px_rgba(62,46,28,0.12)] motion-safe:transition-[transform,box-shadow,border-color] motion-safe:duration-300 motion-safe:hover:-translate-y-0.5 motion-safe:hover:border-[#E5D5BE] motion-safe:hover:shadow-[0_20px_40px_-20px_rgba(62,46,28,0.18)]"
              >
                <details open className="group/card p-4 sm:p-5 lg:p-4 xl:p-6">
                  <summary className="flex cursor-pointer list-none items-start gap-3 sm:gap-4 lg:gap-3 xl:gap-4 [&::-webkit-details-marker]:hidden">
                    <span
                      className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-[#FCECDF] text-[#EE721F] sm:size-12 sm:rounded-[14px] lg:size-10 xl:size-12"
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
                        <h3 className="text-[16px] font-bold leading-snug tracking-[-0.015em] text-[#14251F] sm:text-[18.5px] lg:text-[16.5px] xl:text-[19.5px]">
                          {item.title}
                        </h3>
                        <span
                          aria-hidden="true"
                          className="flex shrink-0 items-center gap-1.5 pt-0.5 sm:gap-2"
                        >
                          <span className="text-[13px] font-bold tabular-nums text-[var(--p-accent)] sm:text-[14.5px]">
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
                            className="-rotate-90 text-[#2C3530] transition-transform duration-200 group-open/card:rotate-0"
                          >
                            <path d="m4 6 4 4 4-4" />
                          </svg>
                        </span>
                      </div>
                      <p className="mt-1.5 text-[13px] leading-[1.52] text-[#45423B] sm:text-[13.5px] lg:text-[12.8px] xl:text-[13.5px]">
                        {item.body}
                      </p>
                    </div>
                  </summary>

                  <div className="mt-3.5 flex items-center gap-2.5 rounded-[12px] bg-[#EEF0E2] px-3.5 py-2.5 sm:mt-4 sm:gap-3 sm:px-4 sm:py-3">
                    <span
                      aria-hidden="true"
                      className="grid size-5 shrink-0 place-items-center rounded-full bg-[#24663B] text-white"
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
                    <p className="text-[12.5px] font-medium leading-snug text-[#1D2D25] sm:text-[13px]">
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
    <section id="screens" aria-labelledby="screens-heading" className="screens-band relative scroll-mt-20 overflow-x-clip border-t border-ink-line bg-ink py-14 text-cream sm:py-20 lg:py-24">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <span className="absolute -left-24 -top-20 h-80 w-80 rounded-full bg-[radial-gradient(circle_at_center,var(--screens-peach-deep),transparent_68%)] opacity-70" />
        <span className="absolute -right-28 top-1/4 h-[26rem] w-[26rem] rounded-full bg-[radial-gradient(circle_at_center,var(--screens-peach),transparent_70%)] opacity-80" />
        <Sprig className="absolute -right-6 top-6 hidden h-44 w-auto rotate-[126deg] text-brass opacity-[0.16] lg:block" weight={1.1} />
        <Sprig className="absolute -bottom-10 left-2 hidden h-52 w-auto rotate-[14deg] text-brass opacity-[0.14] lg:block" weight={1.1} />
      </div>

      <div className="relative mx-auto max-w-[1260px] px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-[54rem] text-center">
          <div aria-hidden="true" className="mx-auto flex items-center justify-center gap-3">
            <span className="h-px w-10 bg-gradient-to-r from-transparent to-brass/50" />
            <Sprig className="h-5 w-auto text-brass/80" weight={1.1} />
            <span className="h-px w-10 bg-gradient-to-l from-transparent to-brass/50" />
          </div>
          <h2 id="screens-heading" className="display mt-4 text-[clamp(1.85rem,6vw,3.35rem)] leading-[1.06] sm:mt-5" data-reveal>
            Three screens, in <em className="font-normal italic text-brass-strong">service order.</em>
          </h2>
        </div>

        <div className="mx-auto mt-10 grid max-w-[420px] gap-5 sm:gap-6 md:max-w-none md:grid-cols-2 lg:mt-16 lg:grid-cols-3" data-screen-gallery>
          {panels.map((panel, index) => (
            <article
              key={panel.kicker}
              data-screen-card
              data-tour-panel
              className={`group relative flex min-w-0 flex-col rounded-[26px] border border-[var(--screens-line)] p-4 shadow-[0_2px_12px_rgba(96,62,32,0.06)] motion-safe:transition-[transform,box-shadow,border-color] motion-safe:duration-300 motion-safe:hover:-translate-y-1 motion-safe:hover:border-brass/35 motion-safe:hover:shadow-[0_34px_60px_-44px_rgba(96,62,32,0.6)] sm:rounded-[28px] sm:p-5 ${
                index === 1
                  ? 'bg-[linear-gradient(165deg,var(--screens-peach),var(--screens-peach-deep))] lg:-mt-6'
                  : 'bg-[var(--screens-card)]'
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
          <AuthHandoffLink href="/signup" className="group inline-flex min-h-12 items-center justify-center gap-2.5 rounded-full bg-brass px-7 py-3 text-[14px] font-semibold text-white shadow-[0_14px_28px_-14px_rgba(255,112,37,0.85)] motion-safe:transition-[transform,background-color] motion-safe:duration-200 motion-safe:hover:-translate-y-0.5 motion-safe:hover:bg-brass-strong focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brass">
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
    <section id="product" aria-labelledby="features-heading" className="relative scroll-mt-20 overflow-x-clip border-t border-ink-line bg-ink py-14 sm:py-20 lg:py-24">
      <div className="mx-auto max-w-[1260px] px-4 sm:px-6 lg:px-8">
        <div data-draw aria-hidden="true" className="mb-8 h-px origin-left bg-gradient-to-r from-forest/40 via-brass/40 to-transparent sm:mb-10" />
        <div className="grid gap-8 sm:gap-10 lg:grid-cols-[minmax(0,0.78fr)_minmax(0,1.22fr)] lg:items-center lg:gap-14 xl:gap-16">
          <div className="flex min-w-0 flex-col md:flex-row md:items-end md:justify-between md:gap-6 lg:block">
            <div className="min-w-0">
              <Eyebrow>Built around service</Eyebrow>
              <h2 id="features-heading" className="display mt-4 max-w-[16ch] text-[clamp(1.9rem,6vw,2.75rem)] leading-[1.04] sm:mt-5 lg:mt-6 lg:text-[clamp(2.25rem,3.4vw,3.35rem)]" data-reveal>
                Less to pass around.<br />
                <span className="text-forest">More time for the <em className="font-normal italic">room.</em></span>
              </h2>
              <div data-rule className="rule-draw mt-5 h-px w-16 sm:mt-6" aria-hidden="true" />
            </div>
            <Link href="/#screens" className="mt-6 inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-2.5 rounded-full border border-forest/20 px-6 text-[13.5px] font-semibold text-forest transition-colors hover:bg-forest-soft focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-forest sm:w-auto md:mt-0 lg:mt-8">
              Explore the screens <span aria-hidden="true">→</span>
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
                      ? 'border-forest bg-forest text-white shadow-[0_22px_46px_-34px_rgba(28,59,43,0.8)] motion-safe:hover:shadow-[0_30px_60px_-36px_rgba(28,59,43,0.9)]'
                      : 'border-ink-line bg-ink-card shadow-[0_2px_18px_rgba(60,40,20,0.05)] motion-safe:hover:border-brass/30 motion-safe:hover:shadow-[0_24px_44px_-32px_rgba(60,40,20,0.5)]'
                  }`}
                >
                  <span aria-hidden="true" className="absolute left-6 top-0 h-px w-12 origin-left scale-x-0 bg-brass transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-x-100" />
                  <div className="flex items-center justify-between gap-3">
                    <span className={`grid size-11 shrink-0 place-items-center rounded-xl transition-colors duration-300 ${featured ? 'bg-white/10 text-brass-soft ring-1 ring-white/15' : 'bg-brass/10 text-brass-strong ring-1 ring-brass/15 group-hover:bg-brass group-hover:text-white'}`} aria-hidden="true">
                      <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d={feature.icon} /></svg>
                    </span>
                    <p className={`text-right text-[10px] font-medium uppercase tracking-[0.08em] ${featured ? 'text-white/90' : 'text-mute'}`}>{feature.role}</p>
                  </div>
                  <h3 className="mt-5 font-display text-[20px] leading-tight tracking-[-0.01em] sm:text-[22px]">{feature.title}</h3>
                  <p className={`mt-2.5 text-[13.5px] leading-[1.65] ${featured ? 'text-white/90' : 'text-mute'}`}>{feature.body}</p>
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
    <section id="pricing" aria-labelledby="pricing-heading" className="border-t border-ink-line bg-white py-14 sm:py-20 lg:py-24">
      <div className="mx-auto max-w-[1260px] px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-[46ch] text-center lg:mx-0 lg:text-left">
          <Eyebrow>Simple &amp; transparent</Eyebrow>
          <h2 id="pricing-heading" className="display mt-4 text-[clamp(1.9rem,6vw,3.35rem)] leading-[1.04] sm:mt-5" data-reveal>
            Start with what you <em className="font-normal italic text-brass-strong">need.</em>
          </h2>
          <div data-rule className="rule-draw mx-auto mt-5 h-px w-16 sm:mt-6 lg:mx-0" aria-hidden="true" />
        </div>

        <div className="mx-auto mt-10 grid max-w-[440px] gap-7 sm:mt-12 md:max-w-none md:grid-cols-2 md:gap-6 lg:grid-cols-3" data-pricing-grid>
          {PLANS.map((plan, index) => (
            <article
              key={plan.id}
              data-pricing-card
              className={`public-card relative flex min-w-0 flex-col rounded-[26px] border bg-ink-card p-6 transition-[border-color,box-shadow,transform] duration-300 hover:-translate-y-1 sm:p-7 ${
                plan.recommended
                  ? 'border-brass/70 shadow-[0_26px_60px_-42px_rgba(191,84,28,0.9)]'
                  : 'border-ink-line hover:border-forest/25 hover:shadow-[0_22px_44px_-34px_rgba(60,40,20,0.45)]'
              } ${index === 2 ? 'md:col-span-2 md:mx-auto md:w-full md:max-w-[420px] lg:col-span-1 lg:max-w-none' : ''}`}
            >
              {plan.recommended ? (
                <span className="absolute -top-3 left-6 rounded-full bg-brass px-3 py-1 text-[9.5px] font-semibold uppercase tracking-[0.14em] text-white shadow-[0_8px_18px_-10px_rgba(191,84,28,0.9)]">
                  Most popular
                </span>
              ) : null}
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="font-display text-[24px] italic leading-none">{plan.name}</h3>
                <span aria-hidden="true" className="font-display text-[13px] italic text-brass/60">({String(index + 1).padStart(2, '0')})</span>
              </div>

              <p className="mt-6 flex items-baseline gap-1.5">
                <span className="font-display tnum text-[40px] leading-none tracking-[-0.03em] sm:text-[46px]">{inr(plan.price)}</span>
                <span className="text-[12.5px] text-mute-dim">/month</span>
              </p>

              <div className="mt-5 h-px bg-ink-line" aria-hidden="true" />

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
                    ? 'bg-brass text-white hover:bg-brass-strong focus-visible:outline-brass'
                    : 'border border-forest/25 text-forest hover:bg-forest-soft focus-visible:outline-forest'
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
    <footer className="relative overflow-x-clip border-t border-ink-line bg-ink" aria-labelledby="close-heading">
      <div className="relative isolate overflow-hidden" data-close>
        <Image
          src="/img/restaurant-interior-light.jpg"
          alt=""
          fill
          sizes="100vw"
          className="-z-20 object-cover opacity-35"
        />
        <div className="absolute inset-0 -z-10 bg-gradient-to-b from-ink via-ink/85 to-ink" aria-hidden="true" />
        <CornerGarden className="bottom-6 left-4 hidden lg:block" tone="text-forest" flip />

        <div className="mx-auto max-w-[1260px] px-4 py-16 text-center sm:px-6 sm:py-22 lg:px-8 lg:py-24">
          <h2 id="close-heading" data-reveal className="display mx-auto max-w-[20ch] text-[clamp(2rem,7vw,3.6rem)] leading-[1.04]">
            Give your next service a <em className="font-normal italic text-forest">clearer flow.</em>
          </h2>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:mt-9 sm:flex-row sm:flex-wrap" data-reveal>
            <AuthHandoffLink
              href="/signup"
              className="inline-flex h-12 w-full max-w-[280px] items-center justify-center gap-2 rounded-full bg-[#8a5f2b] px-7 text-[14px] font-semibold text-white shadow-[0_18px_34px_-22px_rgba(191,84,28,0.95)] transition-[background-color,transform] duration-300 hover:-translate-y-0.5 hover:bg-[#7d5626] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#8a5f2b] motion-reduce:transition-none motion-reduce:hover:translate-y-0 sm:w-auto sm:max-w-none"
            >
              Start {TRIAL_DAYS}-day trial <span aria-hidden="true">→</span>
            </AuthHandoffLink>
            <Link
              href="/pricing"
              className="inline-flex h-12 w-full max-w-[280px] items-center justify-center rounded-full border border-forest/20 px-7 text-[14px] font-medium text-forest transition-colors hover:bg-forest-soft focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-forest sm:w-auto sm:max-w-none"
            >
              See pricing
            </Link>
          </div>
        </div>
      </div>

      <div className="border-t border-ink-line">
        <div className="mx-auto flex max-w-[1260px] flex-col gap-6 px-4 py-9 sm:px-6 sm:py-10 md:flex-row md:items-center md:justify-between lg:px-8">
          <div className="min-w-0">
            <BrandLockup variant="stacked" height={64} className="sm:hidden" />
            <BrandLockup variant="stacked" height={80} className="hidden sm:block" />
            <p className="mt-3 max-w-[44ch] text-[12px] leading-relaxed text-mute-dim">
              AutoDine — operated by Aryan Prashant Patil ·{' '}
              <a href="mailto:iamjarvis9896@gmail.com" className="break-all underline decoration-forest/40 underline-offset-2 transition-colors hover:text-brass-strong sm:break-normal">
                iamjarvis9896@gmail.com
              </a>
            </p>
          </div>

          <nav aria-label="Footer" className="grid grid-cols-2 gap-x-6 gap-y-2.5 text-[13px] text-mute sm:flex sm:flex-wrap sm:gap-x-7 sm:gap-y-3 sm:text-[12.5px]">
            <Link href="/pricing#questions" className="py-1 transition-colors hover:text-brass-strong focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-forest">How billing works</Link>
            <Link href="/pricing" className="py-1 transition-colors hover:text-brass-strong focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-forest">Pricing</Link>
            <Link href="/login" prefetch={false} className="py-1 transition-colors hover:text-brass-strong focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-forest">Sign in</Link>
            <AuthHandoffLink href="/signup" className="py-1 transition-colors hover:text-brass-strong focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-forest">Create account</AuthHandoffLink>
            <Link href="/privacy" className="py-1 transition-colors hover:text-brass-strong">Privacy</Link>
            <Link href="/terms" className="py-1 transition-colors hover:text-brass-strong">Terms</Link>
          </nav>
        </div>
      </div>
      <div className="overflow-hidden border-t border-ink-line px-4 pb-2 pt-5 sm:px-6 sm:pt-6" aria-hidden="true">
        <p
          className="select-none bg-gradient-to-b from-forest/30 via-forest/10 to-forest/0 bg-clip-text text-center font-display text-[clamp(3rem,14.5vw,11.5rem)] font-medium leading-[0.86] tracking-[-0.05em] text-transparent [mask-image:linear-gradient(to_bottom,black_38%,transparent_100%)]"
          data-reveal
        >
          AutoDine
        </p>
      </div>
    </footer>
  );
}

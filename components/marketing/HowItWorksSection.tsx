import Image from 'next/image';
import { BrandLockup } from '@/components/BrandMark';

/**
 * The "How it works" (`#how`) landing section.
 *
 * Uses one semantic heading + one ordered 4-step list (`data-service-flow`)
 * that adapts cleanly between two exact reference layouts:
 *  - Desktop (`lg:`): full-bleed warm bokeh wooden tabletop split banner with
 *    tilted AutoDine phone + freestanding "The King" QR tent stand, overlapping
 *    4-column horizontal step cards joined by orange arrow badges, and a
 *    4-pillar trust pill bar.
 *  - Mobile / tablet (`< lg`): curved sunlit phone showcase with floating
 *    "Scan & Order" QR badge, 4 stacked alternating horizontal cards linked by
 *    a vertical line with orange connector dots, and the compact trust strip.
 *
 * Every decorative phone, cart control, and QR illustration is `aria-hidden`
 * and rendered without `<button>` elements so keyboard focus stays clean.
 */

const QR_ROWS = [
  '111111101011001111111',
  '100000100110101000001',
  '101110101101001011101',
  '101110100010101011101',
  '101110101011101011101',
  '100000101100101000001',
  '111111101010101111111',
  '000000001101000000000',
  '101101110110110101101',
  '010010001001011010010',
  '110111101110100111011',
  '001100010011011000100',
  '101011101100101101110',
  '000000001011010010001',
  '111111100100101011101',
  '100000101110010100010',
  '101110101001101110111',
  '101110100110100010100',
  '101110101101011001011',
  '100000100010110110100',
  '111111101101001011011',
] as const;

const STEPS = [
  {
    n: '01',
    title: 'Scan the QR Code',
    body: 'Each table has a unique QR code. Just scan it with your phone.',
  },
  {
    n: '02',
    title: 'Browse the Menu',
    body: 'Explore our delicious menu with beautiful images and prices.',
  },
  {
    n: '03',
    title: 'Place Your Order',
    body: 'Add items to cart and place your order instantly.',
  },
  {
    n: '04',
    title: 'Enjoy Your Meal',
    body: 'Your order reaches the kitchen and you’re all set!',
  },
] as const;

function CrispQrSvg({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 21 21"
      shapeRendering="crispEdges"
      className={className}
      aria-hidden="true"
    >
      <rect width="21" height="21" fill="#ffffff" />
      {QR_ROWS.map((row, y) =>
        row.split('').map((cell, x) =>
          cell === '1' ? (
            <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="#141816" />
          ) : null,
        ),
      )}
    </svg>
  );
}

function CrownSvg({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 20" fill="none" className={className} aria-hidden="true">
      <path
        d="M3.5 16L1.8 6.8L8.4 10.6L14 3.5L19.6 10.6L26.2 6.8L24.5 16H3.5Z"
        stroke="#B88329"
        strokeWidth="1.65"
        strokeLinejoin="round"
        fill="#E9C26D"
        fillOpacity="0.28"
      />
      <circle cx="1.8" cy="5.6" r="1.15" fill="#B88329" />
      <circle cx="14" cy="2.3" r="1.3" fill="#B88329" />
      <circle cx="26.2" cy="5.6" r="1.15" fill="#B88329" />
      <path d="M5 18.2H23" stroke="#B88329" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function AccentRays({ color = '#E87516', className }: { color?: string; className?: string }) {
  return (
    <svg viewBox="0 0 26 26" fill="none" className={className} aria-hidden="true">
      <path
        d="M5 10L9 3M11 13L21 7M13 19L22 18"
        stroke={color}
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

function BotanicalCorner({ className, stroke = '#CEAC74' }: { className?: string; stroke?: string }) {
  return (
    <svg viewBox="0 0 180 180" fill="none" className={className} aria-hidden="true">
      <path d="M12 168C48 118 92 74 156 26" stroke={stroke} strokeWidth="1.25" strokeLinecap="round" />
      <path
        d="M54 124C34 112 24 88 30 62C56 68 74 88 54 124Z"
        stroke={stroke}
        strokeWidth="1.1"
        fill={stroke}
        fillOpacity="0.06"
      />
      <path d="M54 124C44 102 38 84 30 62" stroke={stroke} strokeWidth="0.9" />
      <path
        d="M84 94C64 84 56 60 62 36C88 42 104 62 84 94Z"
        stroke={stroke}
        strokeWidth="1.1"
        fill={stroke}
        fillOpacity="0.06"
      />
      <path d="M84 94C76 74 70 56 62 36" stroke={stroke} strokeWidth="0.9" />
      <path
        d="M90 100C106 118 132 124 158 114C146 88 122 80 90 100Z"
        stroke={stroke}
        strokeWidth="1.1"
        fill={stroke}
        fillOpacity="0.06"
      />
      <path d="M90 100C114 106 134 110 158 114" stroke={stroke} strokeWidth="0.9" />
      <path
        d="M120 68C136 80 156 80 172 68C160 50 140 48 120 68Z"
        stroke={stroke}
        strokeWidth="1.1"
        fill={stroke}
        fillOpacity="0.06"
      />
      <path
        d="M148 34C146 18 156 8 172 6C174 22 164 34 148 34Z"
        stroke={stroke}
        strokeWidth="1.1"
      />
    </svg>
  );
}

function ClocheLineArt({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 180 120" fill="none" className={className} aria-hidden="true">
      <circle cx="90" cy="24" r="6" stroke="#CFAE77" strokeWidth="1.3" />
      <path d="M84 32C86 30 94 30 96 32" stroke="#CFAE77" strokeWidth="1.2" strokeLinecap="round" />
      <path
        d="M32 82C32 50 58 32 90 32C122 32 148 50 148 82"
        stroke="#CFAE77"
        strokeWidth="1.35"
        fill="#E5C896"
        fillOpacity="0.1"
      />
      <path d="M46 74C52 54 68 44 86 41" stroke="#CFAE77" strokeWidth="0.9" strokeLinecap="round" opacity="0.65" />
      <ellipse cx="90" cy="86" rx="74" ry="12" stroke="#CFAE77" strokeWidth="1.35" fill="#E5C896" fillOpacity="0.08" />
      <path d="M24 91C42 103 138 103 156 91" stroke="#CFAE77" strokeWidth="1.1" opacity="0.7" />
    </svg>
  );
}

function MandalaArc({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 160 160" fill="none" className={className} aria-hidden="true">
      <circle cx="80" cy="80" r="68" stroke="#D7BC91" strokeWidth="0.9" strokeDasharray="3 4" />
      <circle cx="80" cy="80" r="54" stroke="#D7BC91" strokeWidth="0.9" />
      <circle cx="80" cy="80" r="38" stroke="#D7BC91" strokeWidth="0.85" />
      <circle cx="80" cy="80" r="20" stroke="#D7BC91" strokeWidth="0.85" />
      {Array.from({ length: 12 }).map((_, i) => (
        <ellipse
          key={i}
          cx="80"
          cy="34"
          rx="8"
          ry="19"
          stroke="#D7BC91"
          strokeWidth="0.8"
          transform={`rotate(${i * 30} 80 80)`}
        />
      ))}
    </svg>
  );
}

function DesktopHeroPhoneAndStand() {
  const categories = [
    { label: 'All', img: null },
    { label: 'Starters', img: '/img/dishes/paneer-tikka.jpg' },
    { label: 'Main Course', img: '/img/dishes/butter-chicken.jpg' },
    { label: 'Drinks', img: '/img/dishes/masala-chai.jpg' },
  ] as const;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none relative hidden h-[396px] select-none lg:block"
    >
      {/* Handwritten white callout + curved arrow pointing to table tent */}
      <div
        data-how-desktop-callout
        className="absolute right-0 top-[20px] z-20 flex w-[110px] flex-col items-center xl:right-0 xl:top-[32px] xl:w-[116px]"
      >
        <p className="-rotate-[4deg] rounded-lg bg-forest px-2.5 py-1.5 text-center text-[13px] font-semibold leading-[1.22] tracking-[-0.01em] text-white [text-shadow:0_2px_10px_rgba(18,12,6,0.78)] xl:text-[15px]">
          Scan the QR
          <br />
          on your table
        </p>
        <svg
          viewBox="0 0 68 50"
          fill="none"
          className="-ml-10 mt-1 h-9 w-11 text-white drop-shadow-[0_2px_6px_rgba(18,12,6,0.58)] xl:h-11 xl:w-14"
        >
          <path
            d="M52 4C48 25 32 37 11 39"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path
            d="M19 31L9.5 39.2L20 45"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>

      {/* Contact shadow under phone */}
      <div className="absolute bottom-[28px] left-[2px] h-7 w-[190px] rounded-full bg-[#1C1006]/45 blur-md xl:left-[28px] xl:w-[216px]" />

      {/* Contact shadow under QR tent stand */}
      <div className="absolute bottom-[40px] left-[222px] h-7 w-[164px] rounded-full bg-[#1C1006]/42 blur-md xl:left-[284px] xl:w-[182px]" />

      {/* Upright slightly tilted metallic smartphone — aligns directly above Card 03 */}
      <div
        data-how-desktop-phone
        className="absolute bottom-[10px] left-[4px] z-10 w-[186px] origin-bottom rotate-[3.5deg] rounded-[28px] bg-gradient-to-b from-[#49433E] via-[#1C1A18] to-[#322C27] p-[5px] shadow-[0_26px_46px_-14px_rgba(22,12,4,0.68),-4px_0_0_rgba(255,255,255,0.22)_inset] xl:left-[32px] xl:w-[212px] xl:rounded-[30px]"
      >
        {/* Inner metallic rim */}
        <div className="overflow-hidden rounded-[25px] bg-[#FFFDF9] px-2.5 pb-5 pt-2.5 shadow-[0_0_0_1px_rgba(0,0,0,0.08)]">
          {/* Dynamic speaker pill */}
          <div className="mx-auto mb-2 h-[4px] w-12 rounded-full bg-[#1B1A18]/80" />

          {/* AutoDine stacked brand header */}
          <div className="flex flex-col items-center">
            <BrandLockup variant="stacked" height={34} />
            <p className="mt-0.5 text-[6px] font-medium tracking-[0.04em] text-[#5C584F]">
              Smart Restaurant Solutions
            </p>
          </div>

          {/* Dark promotional dish banner */}
          <div className="relative mt-2 h-[82px] overflow-hidden rounded-[10px] bg-[#21150C]">
            <Image
              src="/img/dishes/tandoori-chicken.jpg"
              alt=""
              fill
              sizes="200px"
              className="object-cover object-right brightness-95"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#1A1008]/95 via-[#1A1008]/72 to-transparent" />
            <div className="relative flex h-full flex-col justify-center px-2.5">
              <p className="font-display text-[13.5px] font-semibold leading-[1.15] text-[#FFF8EE]">
                Good Food.
                <br />
                Great Mood.
              </p>
            </div>
          </div>

          {/* 4 circular category selectors */}
          <div className="mt-2.5 grid grid-cols-4 gap-1 text-center">
            {categories.map((cat) => (
              <div key={cat.label} className="flex flex-col items-center gap-0.5">
                {cat.img ? (
                  <span className="relative size-8 overflow-hidden rounded-full border border-[#EFE2CE] bg-[#F6E9D6] shadow-xs">
                    <Image
                      src={cat.img}
                      alt=""
                      fill
                      sizes="36px"
                      className="object-cover"
                    />
                  </span>
                ) : (
                  <span className="grid size-8 place-items-center rounded-full bg-[#3E6A2D] text-white shadow-xs">
                    <svg viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="1.6">
                      <rect x="2" y="2" width="4.5" height="4.5" rx="1" />
                      <rect x="9.5" y="2" width="4.5" height="4.5" rx="1" />
                      <rect x="2" y="9.5" width="4.5" height="4.5" rx="1" />
                      <rect x="9.5" y="9.5" width="4.5" height="4.5" rx="1" />
                    </svg>
                  </span>
                )}
                <span className="truncate text-[6.5px] font-semibold leading-tight text-[#2A2621]">
                  {cat.label}
                </span>
              </div>
            ))}
          </div>

          {/* Our Specials heading */}
          <div className="mt-2.5 flex items-baseline justify-between">
            <p className="text-[9px] font-bold tracking-[-0.01em] text-[#17221B]">Our Specials</p>
            <span className="text-[6.5px] font-semibold text-[#5E574C]">View All →</span>
          </div>

          {/* 2 special dish cards */}
          <div className="mt-1.5 grid grid-cols-2 gap-1.5">
            <div className="overflow-hidden rounded-[8px] border border-[#EFE6D8] bg-white p-1 shadow-xs">
              <div className="relative h-[52px] overflow-hidden rounded-[6px]">
                <Image
                  src="/img/dishes/paneer-butter-masala.jpg"
                  alt=""
                  fill
                  sizes="90px"
                  className="object-cover"
                />
              </div>
              <p className="mt-1 text-[6.8px] font-bold leading-[1.2] text-[#18221C]">
                Paneer Butter
                <br />
                Masala
              </p>
              <div data-how-price-row className="mt-1 flex items-center justify-between">
                <span className="text-[8px] font-extrabold tabular-nums text-[#18221C]">₹280</span>
                <span className="grid size-3.5 place-items-center rounded-full bg-[#F4ECE0] text-[9px] font-bold leading-none text-[#18221C]">
                  +
                </span>
              </div>
            </div>

            <div className="overflow-hidden rounded-[8px] border border-[#EFE6D8] bg-white p-1 shadow-xs">
              <div className="relative h-[52px] overflow-hidden rounded-[6px]">
                <Image
                  src="/img/dishes/masala-chai.jpg"
                  alt=""
                  fill
                  sizes="90px"
                  className="object-cover"
                />
              </div>
              <p className="mt-1 text-[6.8px] font-bold leading-[1.2] text-[#18221C]">
                Masala Chai
                <br />
                <span className="text-transparent">.</span>
              </p>
              <div className="mt-1 flex items-center justify-between">
                <span className="text-[8px] font-extrabold tabular-nums text-[#18221C]">₹40</span>
                <span className="grid size-3.5 place-items-center rounded-full bg-[#F4ECE0] text-[9px] font-bold leading-none text-[#18221C]">
                  +
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Freestanding white acrylic folded QR table tent stand — aligns directly above Card 04 */}
      <div
        data-how-desktop-stand
        className="absolute bottom-[44px] left-[226px] z-10 flex items-end [transform:perspective(780px)_rotateY(-10deg)_rotate(2.5deg)] xl:left-[288px]"
      >
        <div className="relative flex h-[228px] w-[140px] flex-col items-center justify-between overflow-hidden rounded-[5px] border border-[#E5D7C1] bg-gradient-to-br from-[#FFFDF9] via-[#FBF5EA] to-[#ECE0CC] px-3 py-3.5 shadow-[0_22px_34px_-14px_rgba(24,14,4,0.58),2px_0_0_rgba(255,255,255,0.8)_inset] xl:h-[248px] xl:w-[156px] xl:px-3.5 xl:py-4">
          {/* Top crown + restaurant name */}
          <div className="flex flex-col items-center text-center">
            <CrownSvg className="h-5 w-7" />
            <p className="mt-1 text-[13.5px] font-semibold leading-tight tracking-[-0.01em] text-[#1D1C19] xl:text-[14.5px]">
              The King
            </p>
            <p className="mt-1 text-[10px] font-semibold text-[#23221F] xl:mt-1.5 xl:text-[10.5px]">
              Scan to Order
            </p>
          </div>

          {/* Crisp QR matrix */}
          <div className="rounded-[4px] bg-white p-1.5 shadow-[0_0_0_1px_rgba(28,24,18,0.08)]">
            <CrispQrSvg className="size-[82px] xl:size-[92px]" />
          </div>

          {/* Bottom table label */}
          <p
            data-how-table-label
            className="relative z-10 text-[10.5px] font-semibold tracking-[0.01em] text-[#28241E] xl:text-[11px]"
          >
            Table T1
          </p>

          {/* Subtle gold leaf corners matching the printed tent card */}
          <BotanicalCorner className="pointer-events-none absolute -bottom-3 -left-3 h-14 w-14 opacity-50" stroke="#C59B4C" />
          <BotanicalCorner className="pointer-events-none absolute -bottom-3 -right-3 h-14 w-14 -scale-x-100 opacity-50" stroke="#C59B4C" />
        </div>

        {/* Folded triangular side back-wing */}
        <div className="h-[224px] w-[18px] origin-left rounded-r-[4px] border-y border-r border-[#CBBBA0]/80 bg-gradient-to-r from-[#D4C3A7] to-[#EDE2CF] [transform:skewY(18deg)_translateY(-3px)] shadow-[6px_12px_18px_-10px_rgba(20,12,4,0.45)] xl:h-[244px] xl:w-[20px]" />
      </div>
    </div>
  );
}

function MobileHeroPhoneShowcase() {
  const categories = [
    { label: 'All', img: null },
    { label: 'Starters', img: '/img/dishes/paneer-tikka.jpg' },
    { label: 'Main Course', img: '/img/dishes/butter-chicken.jpg' },
    { label: 'Breads', img: '/img/dishes/butter-naan.jpg' },
  ] as const;

  return (
    <div
      aria-hidden="true"
      className="relative h-[268px] w-full overflow-hidden rounded-[26px] bg-[#EFE3D0] shadow-[0_14px_30px_-20px_rgba(62,38,14,0.32)] select-none sm:h-[318px] sm:rounded-none sm:rounded-bl-[104px] sm:rounded-tl-[28px] sm:shadow-none md:h-[356px] md:rounded-bl-[126px] lg:hidden"
    >
      <Image
        src="/img/how-table-bg.jpg"
        alt=""
        fill
        sizes="(min-width: 640px) 52vw, 100vw"
        className="object-cover object-center brightness-[1.03]"
      />
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(125deg, rgba(253,245,234,0.78) 0%, rgba(253,245,234,0.24) 44%, rgba(253,245,234,0.05) 100%)',
        }}
      />

      {/* Centered inner composition on stacked phones (< 640px), flush-balanced on side-by-side tablet (sm..md) */}
      <div className="relative mx-auto h-full w-full max-w-[320px] sm:max-w-[340px] md:max-w-[390px]">
        {/* Orange sparkle rays top-left of phone */}
        <AccentRays
          color="#F07B29"
          className="absolute left-3 top-5 z-20 size-5 -scale-x-100 -rotate-12 sm:left-3 sm:top-6 sm:size-6 md:left-5"
        />

        {/* Tilted phone matching mobile vertical reference */}
        <div
          data-how-mobile-phone
          className="absolute bottom-[-22px] left-[24px] z-10 w-[154px] origin-bottom rotate-[4.5deg] rounded-[24px] bg-gradient-to-b from-[#49433E] via-[#1B1917] to-[#2F2924] p-[4px] shadow-[0_18px_36px_-12px_rgba(26,15,6,0.58)] sm:bottom-[-28px] sm:left-[16px] sm:w-[166px] sm:rounded-[27px] sm:p-[4.5px] md:bottom-[-24px] md:left-[24px] md:w-[192px] md:rounded-[29px] md:p-[5px]"
        >
          <div className="overflow-hidden rounded-[20px] bg-[#FFFDF9] px-2 pb-5 pt-1.5 sm:rounded-[22px] sm:px-2.5 sm:pt-2 md:rounded-[24px]">
            {/* Status bar */}
            <div className="flex items-center justify-between px-1 text-[6px] font-bold text-[#1A1A18] sm:text-[7px]">
              <span>9:41</span>
              <span className="flex items-center gap-0.5">
                <span className="inline-block h-[4px] w-[6px] rounded-[1px] bg-[#1A1A18]" />
                <span className="inline-block h-[4.5px] w-[9px] rounded-[1px] border border-[#1A1A18] bg-[#1A1A18]" />
              </span>
            </div>

            {/* The King brand header */}
            <div className="mt-1 flex flex-col items-center text-center">
              <CrownSvg className="h-3 w-4 sm:h-3.5 sm:w-5" />
              <p className="text-[9px] font-bold leading-tight text-[#1C1B18] sm:text-[10.5px] md:text-[11.5px]">
                The King
              </p>
              <p className="text-[4.8px] font-medium text-[#6B645A] sm:text-[5.5px]">
                Restaurant &amp; Cafe
              </p>
            </div>

            {/* Royal Taste hero banner */}
            <div className="relative mt-1.5 h-[58px] overflow-hidden rounded-[8px] bg-[#21150C] sm:h-[68px] md:h-[78px]">
              <Image
                src="/img/dishes/tandoori-chicken.jpg"
                alt=""
                fill
                sizes="190px"
                className="object-cover object-right"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-[#1A1008]/95 via-[#1A1008]/72 to-transparent" />
              <div className="relative flex h-full flex-col justify-center px-2">
                <p className="font-display text-[9px] font-semibold italic leading-[1.12] text-[#FFF8EE] sm:text-[10.5px] md:text-[11.5px]">
                  Royal Taste,
                  <br />
                  Right Here!
                </p>
                <span className="mt-1 inline-flex w-fit items-center rounded-full bg-[#E87A24] px-1.5 py-[2px] text-[4.8px] font-bold text-white sm:text-[5.5px]">
                  Special Offers →
                </span>
              </div>
            </div>

            {/* 4 circular category icons */}
            <div className="mt-1.5 grid grid-cols-4 gap-0.5 text-center sm:mt-2 sm:gap-1">
              {categories.map((cat) => (
                <div key={cat.label} className="flex flex-col items-center gap-0.5">
                  {cat.img ? (
                    <span className="relative size-5 overflow-hidden rounded-full border border-[#EFE2CE] sm:size-6 md:size-7">
                      <Image src={cat.img} alt="" fill sizes="28px" className="object-cover" />
                    </span>
                  ) : (
                    <span className="grid size-5 place-items-center rounded-full bg-[#24451E] text-white sm:size-6 md:size-7">
                      <svg viewBox="0 0 16 16" className="size-2.5 md:size-3" fill="none" stroke="currentColor" strokeWidth="1.8">
                        <rect x="2" y="2" width="4.5" height="4.5" rx="1" />
                        <rect x="9.5" y="2" width="4.5" height="4.5" rx="1" />
                        <rect x="2" y="9.5" width="4.5" height="4.5" rx="1" />
                        <rect x="9.5" y="9.5" width="4.5" height="4.5" rx="1" />
                      </svg>
                    </span>
                  )}
                  <span className="truncate text-[4.6px] font-semibold text-[#2A2621] sm:text-[5.3px] md:text-[6px]">
                    {cat.label}
                  </span>
                </div>
              ))}
            </div>

            {/* Our Special Dishes */}
            <div className="mt-1.5 flex items-baseline justify-between sm:mt-2">
              <p className="text-[6.2px] font-bold text-[#17221B] sm:text-[7.2px] md:text-[8px]">
                Our Special Dishes
              </p>
              <span className="text-[4.8px] font-semibold text-[#665F54] sm:text-[5.4px]">
                View All →
              </span>
            </div>

            <div className="mt-1 grid grid-cols-2 gap-1">
              <div className="overflow-hidden rounded-[6px] border border-[#EFE6D8] bg-white p-0.5 sm:p-1">
                <div className="relative h-[34px] overflow-hidden rounded-[4px] sm:h-[42px] md:h-[48px]">
                  <Image
                    src="/img/dishes/paneer-butter-masala.jpg"
                    alt=""
                    fill
                    sizes="80px"
                    className="object-cover"
                  />
                </div>
                <p className="mt-0.5 truncate text-[5.2px] font-bold text-[#18221C] sm:text-[6px]">
                  Paneer Butter
                </p>
                <div className="flex items-center justify-between text-[5.8px] font-extrabold text-[#18221C] sm:text-[6.5px]">
                  <span>₹280</span>
                  <span>+</span>
                </div>
              </div>
              <div className="overflow-hidden rounded-[6px] border border-[#EFE6D8] bg-white p-0.5 sm:p-1">
                <div className="relative h-[34px] overflow-hidden rounded-[4px] sm:h-[42px] md:h-[48px]">
                  <Image
                    src="/img/dishes/masala-chai.jpg"
                    alt=""
                    fill
                    sizes="80px"
                    className="object-cover"
                  />
                </div>
                <p className="mt-0.5 truncate text-[5.2px] font-bold text-[#18221C] sm:text-[6px]">
                  Masala Chai
                </p>
                <div className="flex items-center justify-between text-[5.8px] font-extrabold text-[#18221C] sm:text-[6.5px]">
                  <span>₹40</span>
                  <span>+</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Floating white Scan & Order QR card + curved white arrow */}
        <div
          data-how-mobile-qr
          className="absolute right-4 top-[56px] z-20 flex flex-col items-center sm:right-3 sm:top-[76px] md:right-5 md:top-[84px]"
        >
          <div className="rotate-[4deg] rounded-[12px] bg-white p-2 text-center shadow-[0_12px_26px_-8px_rgba(32,18,6,0.4)] md:rounded-[14px] md:p-2.5">
            <CrispQrSvg className="size-[52px] sm:size-[54px] md:size-[64px]" />
            <p className="mt-1 text-[6.5px] font-bold tracking-[0.01em] text-[#1D1B18] md:text-[7.5px]">
              Scan &amp; Order
            </p>
          </div>
          <svg
            viewBox="0 0 56 36"
            fill="none"
            className="-ml-8 mt-1.5 h-7 w-11 text-white drop-shadow-[0_2px_5px_rgba(24,14,6,0.5)] md:h-9 md:w-14"
          >
            <path
              d="M46 3C40 19 25 27 8 27"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <path
              d="M15 20L7 27L16 33"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      </div>
    </div>
  );
}

function StepVisual({ step }: { step: '01' | '02' | '03' | '04' }) {
  if (step === '01') {
    return (
      <div
        aria-hidden="true"
        className="relative h-[120px] w-full overflow-hidden rounded-[16px] min-[360px]:h-[96px] sm:h-[120px] md:h-[138px] lg:h-[168px] lg:rounded-none"
      >
        {/* Mobile: dark "The King" tabletop acrylic QR stand photo */}
        <Image
          src="/img/how-mobile-qr-stand.jpg"
          alt=""
          fill
          sizes="(min-width: 1024px) 1px, 46vw"
          className="object-cover object-center lg:hidden"
        />
        {/* Desktop: hands holding smartphone scanning white "The King" table tent */}
        <Image
          src="/img/how-step1-scan.jpg"
          alt=""
          fill
          sizes="(min-width: 1024px) 25vw, 1px"
          className="hidden object-cover object-center lg:block"
        />
        <div className="pointer-events-none absolute inset-x-0 top-0 hidden h-10 bg-gradient-to-b from-white to-transparent lg:block" />
        <AccentRays
          color="#E87516"
          className="pointer-events-none absolute right-2 top-3 size-5 rotate-6 lg:right-3.5 lg:top-4 lg:size-6"
        />
      </div>
    );
  }

  if (step === '02') {
    return (
      <div
        aria-hidden="true"
        className="relative flex h-[120px] w-full items-end justify-center overflow-hidden rounded-[16px] bg-gradient-to-b from-[#F5E8D5] via-[#EEDAC0] to-[#DEC09B] min-[360px]:h-[96px] sm:h-[120px] md:h-[138px] lg:h-[168px] lg:rounded-none lg:from-[#FFFCF7] lg:via-[#F4E6D2] lg:to-[#E2C6A1]"
      >
        {/* Soft blurred greenery accent */}
        <span className="pointer-events-none absolute -left-3 bottom-3 size-12 rounded-full bg-[#4F7D34]/45 blur-md lg:bottom-5 lg:size-16" />
        <span className="pointer-events-none absolute right-2 top-4 size-10 rounded-full bg-[#FFF7EA]/70 blur-md" />

        {/* Tilted smartphone card showing Butter Chicken */}
        <div className="relative z-10 -mb-3 w-[112px] rotate-[4deg] rounded-t-[18px] bg-gradient-to-b from-[#3A3531] to-[#1A1816] p-[3.5px] pb-0 shadow-[0_12px_24px_-8px_rgba(32,18,6,0.52)] sm:w-[136px] lg:-mb-4 lg:w-[172px] lg:-rotate-[4.5deg] lg:rounded-t-[24px] lg:p-[4.5px] lg:pb-0">
          <div className="overflow-hidden rounded-t-[14px] bg-[#FFFDF9] px-1.5 pb-4 pt-1 sm:px-2 lg:rounded-t-[19px] lg:px-2.5 lg:pb-6 lg:pt-2">
            {/* Compact status bar on mobile reference */}
            <div className="mb-1 flex items-center justify-between px-0.5 text-[5.5px] font-bold text-[#1B1A18] sm:text-[6.5px] lg:mb-1.5">
              <span>9:41</span>
              <span className="h-[3px] w-6 rounded-full bg-[#242220]/75 lg:w-9" />
              <span className="inline-block h-[4px] w-[7px] rounded-[1px] bg-[#1B1A18]" />
            </div>

            <div className="relative h-[44px] overflow-hidden rounded-[8px] sm:h-[56px] lg:h-[78px] lg:rounded-[11px]">
              <Image
                src="/img/dishes/butter-chicken.jpg"
                alt=""
                fill
                sizes="(min-width: 1024px) 180px, 140px"
                className="object-cover"
              />
            </div>

            <div className="mt-1 flex items-center justify-between gap-1 px-0.5 sm:mt-1.5 lg:mt-2">
              <div className="min-w-0 leading-tight">
                <p className="truncate text-[6.5px] font-bold text-[#151D18] sm:text-[8px] lg:text-[10.5px]">
                  Butter Chicken
                </p>
                <p className="text-[6.5px] font-extrabold tabular-nums text-[#151D18] sm:text-[8px] lg:text-[10.5px]">
                  ₹280
                </p>
              </div>
              <span className="grid size-4 shrink-0 place-items-center rounded-full bg-[#13422D] text-[9px] font-bold leading-none text-white sm:size-5 sm:text-[11px] lg:size-6 lg:text-[13px]">
                +
              </span>
            </div>
          </div>
        </div>

        <AccentRays
          color="#133D29"
          className="pointer-events-none absolute right-2 top-3 hidden size-6 rotate-12 lg:right-3 lg:top-6 lg:block"
        />
      </div>
    );
  }

  if (step === '03') {
    return (
      <div
        aria-hidden="true"
        className="relative flex h-[120px] w-full items-center justify-center overflow-hidden rounded-[16px] bg-[radial-gradient(circle_at_24%_70%,#E9D4B6_0%,#FBF3E6_65%,#FFFBF4_100%)] px-2 min-[360px]:h-[96px] sm:h-[120px] sm:px-3 md:h-[138px] lg:h-[168px] lg:rounded-none lg:bg-[radial-gradient(circle_at_50%_60%,#EFE0C8_0%,#FAF0E1_55%,#FFFCF7_92%)] lg:px-5"
      >
        {/* Subtle potted plant bokeh dot on far left (mobile ref) */}
        <span className="pointer-events-none absolute -left-2 bottom-2 size-10 rounded-full bg-[#6A9447]/35 blur-md lg:hidden" />

        {/* Floating tilted white cart card */}
        <div className="relative z-10 w-full max-w-[196px] -rotate-[1.8deg] rounded-[13px] border border-[#F1E6D6] bg-white px-2.5 py-2 shadow-[0_14px_28px_-10px_rgba(78,50,18,0.2)] sm:max-w-[230px] sm:rounded-[16px] sm:px-3.5 sm:py-2.5 lg:max-w-none lg:rounded-[18px] lg:px-4 lg:py-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="relative shrink-0 text-[#123927]">
              <svg
                viewBox="0 0 28 26"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="size-6 sm:size-7 lg:size-9"
              >
                <path d="M2 4h3.5l2.8 12.2a1.4 1.4 0 0 0 1.4 1.1h11.6a1.4 1.4 0 0 0 1.4-1.1L24.5 8H7" />
                <circle cx="11" cy="22" r="1.7" fill="currentColor" stroke="none" />
                <circle cx="20" cy="22" r="1.7" fill="currentColor" stroke="none" />
              </svg>
              <span className="absolute -right-1.5 -top-1 grid size-3.5 place-items-center rounded-full bg-[#E87516] text-[7.5px] font-extrabold leading-none text-white shadow-xs sm:size-4 sm:text-[8.5px] lg:size-[18px] lg:text-[9.5px]">
                2
              </span>
            </div>

            {/* Mobile horizontal layout (`Your Cart` + `₹420`) */}
            <div className="flex flex-1 items-baseline justify-between gap-1 lg:hidden">
              <span className="text-[8.5px] font-semibold text-[#17211B] sm:text-[10.5px]">
                Your Cart
              </span>
              <span className="text-[10px] font-extrabold tabular-nums text-[#141D17] sm:text-[12.5px]">
                ₹420
              </span>
            </div>

            {/* Desktop stacked layout (`Your Cart` / `₹560`) */}
            <div className="hidden flex-1 text-left leading-tight lg:block lg:pl-2">
              <p className="text-[12.5px] font-bold text-[#17211B]">Your Cart</p>
              <p className="mt-0.5 text-[16px] font-extrabold tabular-nums text-[#141D17]">
                ₹560
              </p>
            </div>
          </div>

          <span className="mt-2 flex w-full items-center justify-center gap-1 rounded-full bg-[#E87516] py-1 text-[8.5px] font-bold text-white shadow-[0_6px_14px_-6px_rgba(232,117,22,0.7)] sm:mt-2.5 sm:py-1.5 sm:text-[10.5px] lg:mt-3 lg:py-2 lg:text-[12.5px]">
            Place Order
            <span>→</span>
          </span>

          <AccentRays
            color="#E87516"
            className="pointer-events-none absolute -right-2 top-3 hidden size-5 rotate-12 lg:block"
          />
        </div>
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className="relative h-[120px] w-full overflow-hidden rounded-[16px] min-[360px]:h-[96px] sm:h-[120px] md:h-[138px] lg:h-[168px] lg:rounded-none"
    >
      {/* Mobile: gleaming chrome service call bell photo */}
      <Image
        src="/img/how-mobile-bell.jpg"
        alt=""
        fill
        sizes="(min-width: 1024px) 1px, 46vw"
        className="object-cover object-center lg:hidden"
      />
      {/* Desktop: rich black plate of aromatic biryani photo */}
      <Image
        src="/img/how-step4-biryani.jpg"
        alt=""
        fill
        sizes="(min-width: 1024px) 25vw, 1px"
        className="hidden object-cover object-[center_74%] lg:block"
      />
      <div className="pointer-events-none absolute inset-x-0 top-0 hidden h-10 bg-gradient-to-b from-[#FFFCF7] to-transparent lg:block" />
      <AccentRays
        color="#133D29"
        className="pointer-events-none absolute right-2.5 top-3 hidden size-6 rotate-6 lg:block"
      />
    </div>
  );
}

const DESKTOP_PILLARS = [
  {
    title: 'No App Download',
    sub: 'Just Scan & Order',
    icon: (
      <svg viewBox="0 0 24 24" className="size-6 text-[#102F21]" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M13 2L4.5 13.5H12L11 22L19.5 10.5H12L13 2Z" />
      </svg>
    ),
  },
  {
    title: 'Safe & Secure',
    sub: 'Ordering',
    icon: (
      <svg viewBox="0 0 24 24" className="size-6 text-[#103725]" fill="currentColor">
        <path d="M12 2.4L4.5 5.4V11.3C4.5 16.2 7.7 20.6 12 22C16.3 20.6 19.5 16.2 19.5 11.3V5.4L12 2.4Z" />
        <path
          d="M9.1 12.1L11.1 14.1L15.3 9.9"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    title: 'Faster Service',
    sub: 'Happier Guests',
    icon: (
      <svg viewBox="0 0 24 24" className="size-6 text-[#102F21]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M6.5 14.5C4.6 14.3 3.2 12.7 3.2 10.8C3.2 8.7 4.9 7 7 7C7.6 5.1 9.6 3.8 12 3.8C14.4 3.8 16.4 5.1 17 7C19.1 7 20.8 8.7 20.8 10.8C20.8 12.7 19.4 14.3 17.5 14.5V19C17.5 19.6 17 20 16.5 20H7.5C7 20 6.5 19.6 6.5 19V14.5Z" />
        <path d="M6.5 17H17.5" />
      </svg>
    ),
  },
  {
    title: 'Smart Restaurant',
    sub: 'Management',
    icon: (
      <svg viewBox="0 0 24 24" className="size-6 text-[#103725]" fill="currentColor">
        <rect x="4" y="13" width="4" height="7" rx="1.2" />
        <rect x="10" y="9.5" width="4" height="10.5" rx="1.2" />
        <rect x="16" y="5" width="4" height="15" rx="1.2" />
        <path d="M4.5 11L12 6.2L17.8 3.2" fill="none" stroke="#103725" strokeWidth="1.7" strokeLinecap="round" />
      </svg>
    ),
  },
] as const;

export function HowItWorksSection() {
  return (
    <section
      id="how"
      aria-labelledby="how-heading"
      className="relative scroll-mt-20 overflow-x-clip bg-[#FBF8F2] pb-16 pt-4 text-[#172B23] sm:pb-20 sm:pt-6 lg:pb-22 lg:pt-8"
    >
      {/* Whisper-soft warm cream radial cushion fading completely to #FBF8F2 */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute inset-x-0 top-[56%] h-[540px] -translate-y-1/2 bg-[radial-gradient(ellipse_70%_58%_at_50%_50%,rgba(242,232,216,0.52)_0%,rgba(251,248,242,0)_76%)]" />
      </div>

      {/* Subtle decorative corner ornaments kept gentle on the continuous ivory canvas */}
      <BotanicalCorner className="pointer-events-none absolute -left-8 top-2 z-10 hidden h-32 w-32 rotate-[92deg] opacity-30 lg:block" />
      <ClocheLineArt className="pointer-events-none absolute bottom-2 -left-10 z-0 hidden h-24 w-40 opacity-30 lg:block" />
      <BotanicalCorner className="pointer-events-none absolute bottom-0 -right-8 z-0 hidden h-34 w-34 -rotate-12 opacity-30 lg:block" />

      {/* Mobile subtle mandala + corner flourishes */}
      <MandalaArc className="pointer-events-none absolute -left-14 top-[224px] z-0 size-36 opacity-30 lg:hidden" />
      <ClocheLineArt className="pointer-events-none absolute bottom-10 -right-10 z-0 h-24 w-36 opacity-25 lg:hidden" />
      <BotanicalCorner
        className="pointer-events-none absolute bottom-0 -left-4 z-10 h-24 w-24 rotate-[16deg] opacity-35 lg:hidden"
        stroke="#4D6E59"
      />

      {/* --------------------------------------------------- TOP BANNER */}
      <div className="relative">
        {/* Desktop right-side warm bokeh tabletop photo feathered softly on ALL
            four sides into #FBF8F2 so there is zero sharp colour break or seam */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 hidden w-[66%] overflow-hidden lg:block"
        >
          <Image
            src="/img/how-table-bg.jpg"
            alt=""
            fill
            sizes="66vw"
            className="object-cover object-[center_74%] opacity-70"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(to right, #FBF8F2 0%, #FBF8F2 18%, rgba(251,248,242,0.9) 32%, rgba(251,248,242,0.42) 50%, rgba(251,248,242,0.16) 76%, #FBF8F2 100%)',
            }}
          />
          <div
            className="absolute inset-x-0 top-0 h-32"
            style={{
              background:
                'linear-gradient(to bottom, #FBF8F2 0%, rgba(251,248,242,0.72) 48%, transparent 100%)',
            }}
          />
          <div
            className="absolute inset-x-0 bottom-0 h-32"
            style={{
              background:
                'linear-gradient(to top, #FBF8F2 0%, rgba(251,248,242,0.76) 46%, transparent 100%)',
            }}
          />
        </div>

        <div className="relative mx-auto max-w-[1260px] px-4 pt-12 sm:px-6 sm:pt-14 lg:px-8 lg:pb-10 lg:pt-16">
          <div className="grid items-center gap-6 sm:grid-cols-[1.02fr_0.98fr] sm:gap-6 lg:grid-cols-[1.02fr_0.98fr] lg:gap-4">
            {/* Left headline block (shared single semantic h2) */}
            <div className="relative z-10 min-w-0 sm:pb-2 lg:pb-16 lg:pr-4">
              <p className="inline-flex items-center gap-2 rounded-full border border-[#F4D6B8] bg-[#FFF1E3] px-3.5 py-1.5 text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#B95308]">
                <span aria-hidden="true" className="size-1.5 rounded-full bg-[#E87516]" />
                How it works
              </p>

              <h2
                id="how-heading"
                className="display mt-4 text-[clamp(1.9rem,7.8vw,2.5rem)] font-bold leading-[1.07] tracking-[-0.028em] text-[#172B23] sm:mt-5 sm:text-[clamp(2rem,4.5vw,2.85rem)] lg:text-[clamp(2.55rem,3.5vw,3.45rem)] lg:leading-[1.06]"
                data-reveal
              >
                From Scan to Service —
                <br />
                in Just{' '}
                <span className="text-[#E87516]">
                  4 Simple Steps.
                </span>
              </h2>

              <p
                className="mt-3.5 max-w-[36ch] text-[14px] leading-[1.58] text-[#4F5951] sm:mt-4 sm:text-[15.5px] lg:mt-5 lg:max-w-[38ch] lg:text-[17px] lg:leading-[1.58]"
                data-reveal
              >
                A seamless ordering experience for your guests, and effortless management for you.
              </p>
            </div>

            {/* Right visual showcase: centered card on phones, curved flush bubble on tablet, tabletop staging on desktop */}
            <div className="sm:-mr-6 lg:mr-0">
              <MobileHeroPhoneShowcase />
              <DesktopHeroPhoneAndStand />
            </div>
          </div>
        </div>
      </div>

      {/* ------------------------------------------------ 4 STEP CARDS */}
      <div className="relative z-20 mx-auto mt-7 max-w-[1260px] px-4 sm:mt-9 sm:px-6 lg:-mt-14 lg:px-8">
        <div className="relative mx-auto max-w-[780px] lg:max-w-none">
          {/* Mobile vertical connecting line linking steps 01 -> 04 */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-12 left-[28px] top-12 w-[1.5px] bg-[#E6D9C5] sm:left-[36px] lg:hidden"
          />

          <ol
            aria-label="Restaurant service in four steps"
            data-service-flow
            className="relative grid gap-3.5 sm:gap-4 lg:grid-cols-4 lg:gap-5 xl:gap-7"
          >
            {STEPS.map((step, index) => {
              const visualFirstMobile = index % 2 === 1;
              const isLast = index === STEPS.length - 1;

              return (
                <li
                  key={step.n}
                  data-service-step={step.n}
                  className="group relative min-w-0"
                >
                  <div className="flex h-full flex-col overflow-hidden rounded-[22px] border border-[#ECE2D4] bg-white shadow-[0_10px_28px_-14px_rgba(62,46,28,0.12)] motion-safe:transition-[transform,box-shadow,border-color] motion-safe:duration-300 motion-safe:hover:-translate-y-1 motion-safe:hover:border-[#E87516]/40 motion-safe:hover:shadow-[0_22px_42px_-18px_rgba(62,46,28,0.18)] lg:rounded-[24px]">
                    <div className="grid flex-1 items-center gap-3 p-3 min-[360px]:grid-cols-12 min-[360px]:gap-2.5 sm:gap-4 sm:p-4 lg:flex lg:flex-col lg:items-stretch lg:gap-0 lg:p-0">
                      {/* Copy block */}
                      <div
                        className={[
                          'flex min-w-0 items-start gap-2.5 sm:gap-3.5 lg:gap-2.5 lg:px-4 lg:pb-3 lg:pt-4 xl:gap-3 xl:px-5 xl:pb-3.5 xl:pt-5',
                          visualFirstMobile
                            ? 'min-[360px]:order-2 min-[360px]:col-span-7 lg:order-1'
                            : 'min-[360px]:order-1 min-[360px]:col-span-7 lg:order-1',
                        ].join(' ')}
                      >
                        <span
                          aria-hidden="true"
                          className="grid size-8 shrink-0 place-items-center rounded-full border border-[#F4D6B8] bg-[#FFF1E3] text-[13px] font-extrabold tabular-nums text-[#C95D0A] sm:size-10 sm:text-[15px] lg:size-8 lg:text-[13px] xl:size-9 xl:text-[14px]"
                        >
                          {step.n}
                        </span>

                        <div className="min-w-0 flex-1">
                          <h3 className="text-[14.5px] font-bold leading-snug tracking-[-0.015em] text-[#172B23] sm:text-[18px] lg:text-[15.5px] xl:text-[17.5px]">
                            {step.title}
                          </h3>
                          <p className="mt-0.5 text-[11.5px] leading-[1.45] text-[#4F5951] sm:mt-1 sm:text-[13.5px] lg:mt-1.5 lg:text-[12px] lg:leading-[1.46] xl:text-[12.8px]">
                            {step.body}
                          </p>
                        </div>

                        {/* Mobile Step 04 cheerful smiley face accent */}
                        {step.n === '04' ? (
                          <div
                            aria-hidden="true"
                            className="relative hidden shrink-0 self-center pr-0.5 text-[#172B23] min-[500px]:block lg:hidden"
                          >
                            <svg
                              viewBox="0 0 36 36"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2.1"
                              strokeLinecap="round"
                              className="size-8 sm:size-9"
                            >
                              <circle cx="18" cy="18" r="13" />
                              <circle cx="13.5" cy="15" r="1.4" fill="currentColor" stroke="none" />
                              <circle cx="22.5" cy="15" r="1.4" fill="currentColor" stroke="none" />
                              <path d="M12.5 20.5C14 23.2 16 24.4 18 24.4C20 24.4 22 23.2 23.5 20.5" />
                            </svg>
                            <AccentRays
                              color="#E87516"
                              className="absolute -right-2.5 -top-2 size-4"
                            />
                          </div>
                        ) : null}
                      </div>

                      {/* Visual frame */}
                      <div
                        className={[
                          'min-w-0 lg:mt-auto',
                          visualFirstMobile
                            ? 'min-[360px]:order-1 min-[360px]:col-span-5 lg:order-2'
                            : 'min-[360px]:order-2 min-[360px]:col-span-5 lg:order-2',
                        ].join(' ')}
                      >
                        <StepVisual step={step.n} />
                      </div>
                    </div>
                  </div>

                  {/* Mobile orange timeline dot between stacked cards */}
                  {!isLast ? (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute -bottom-[11px] left-[23.5px] z-30 size-[10px] rounded-full bg-[#E87516] ring-2 ring-[#FBF8F2] sm:-bottom-[12px] sm:left-[31.5px] lg:hidden"
                    />
                  ) : null}

                  {/* Desktop orange circular right-arrow connector dead-center in gap */}
                  {!isLast ? (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute left-[calc(100%+10px)] top-1/2 z-30 hidden size-7 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-[#E87516] text-white shadow-[0_6px_14px_-4px_rgba(232,117,22,0.58)] lg:grid xl:left-[calc(100%+14px)] xl:size-8"
                    >
                      <svg
                        viewBox="0 0 16 16"
                        className="size-3.5 xl:size-4"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.1"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M3.5 8h9M8.8 4.2L12.6 8l-3.8 3.8" />
                      </svg>
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ol>
        </div>

        {/* --------------------------------------- BOTTOM TRUST STRIPS */}

        {/* Desktop 4-pillar crisp white rounded pill bar */}
        <ul
          aria-label="Ordering benefits"
          className="mx-auto mt-9 hidden max-w-[1000px] grid-cols-4 items-center divide-x divide-[#EFE6D8] rounded-[22px] border border-[#ECE2D4] bg-white px-4 py-4 shadow-[0_8px_24px_-16px_rgba(62,46,28,0.12)] lg:grid"
        >
          {DESKTOP_PILLARS.map((item) => (
            <li key={item.title} className="flex items-center justify-center gap-3 px-3 xl:px-4">
              <span aria-hidden="true" className="shrink-0">
                {item.icon}
              </span>
              <div className="min-w-0 leading-tight">
                <p className="text-[12.5px] font-bold text-[#172B23] xl:text-[13.5px]">{item.title}</p>
                <p className="mt-0.5 text-[11px] font-medium text-[#4F5951] xl:text-[11.5px]">{item.sub}</p>
              </div>
            </li>
          ))}
        </ul>

        {/* Mobile / tablet compact trust strip */}
        <div className="relative z-10 mx-auto mt-6 flex max-w-[780px] flex-col items-start gap-2.5 rounded-[18px] border border-[#ECE2D4] bg-white px-4 py-3 shadow-[0_6px_18px_-14px_rgba(62,46,28,0.12)] min-[430px]:flex-row min-[430px]:items-center min-[430px]:justify-between sm:px-5 sm:py-3.5 lg:hidden">
          <div className="flex min-w-0 items-center gap-2.5">
            <span aria-hidden="true" className="shrink-0 text-[#E87516]">
              <svg viewBox="0 0 24 24" className="size-6" fill="currentColor">
                <path d="M12 2.4L4.5 5.4V11.3C4.5 16.2 7.7 20.6 12 22C16.3 20.6 19.5 16.2 19.5 11.3V5.4L12 2.4Z" />
                <path
                  d="M9.1 12.1L11.1 14.1L15.3 9.9"
                  fill="none"
                  stroke="#FFFFFF"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
            <p className="text-[12px] font-medium leading-snug text-[#172B23] sm:text-[13.5px]">
              No app download. No hassle. Just great food.
            </p>
          </div>

          <div className="flex w-full shrink-0 items-center border-t border-[#EFE6D8] pt-2 min-[430px]:w-auto min-[430px]:border-l min-[430px]:border-t-0 min-[430px]:pl-4 min-[430px]:pt-0 sm:pl-5">
            <div className="leading-none">
              <p className="text-[15px] font-extrabold tracking-[-0.025em] sm:text-[17px]">
                <span className="text-[#172B23]">Auto</span>
                <span className="text-[#E87516]">Dine</span>
              </p>
              <p className="mt-0.5 text-[7px] font-medium tracking-[0.02em] text-[#6F746C] sm:text-[7.5px]">
                Smart Restaurant Solutions
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

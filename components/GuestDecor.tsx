import Image from 'next/image';

/**
 * Purely decorative & semantic crisp vector motifs shared across the post-QR
 * guest screens (Menu, Cart, Checkout, Order Tracking).
 *
 * Every decorative piece is `aria-hidden="true"` and `pointer-events-none`,
 * styled solely via CSS tokens (`var(--g-botanical)`, `var(--g-cta)`,
 * `var(--g-forest)`) so it adapts seamlessly and adds zero image weight.
 */

export function BotanicalSprig({
  className = '',
  flip = false,
}: {
  className?: string;
  flip?: boolean;
}) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 120 120"
      fill="none"
      className={['pointer-events-none select-none', className].join(' ')}
      style={{
        color: 'var(--g-botanical)',
        transform: flip ? 'scaleX(-1)' : undefined,
      }}
    >
      <path
        d="M12 108C34 78 58 52 102 18"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
        opacity="0.5"
      />
      <path
        d="M32 82C18 76 14 60 22 48C34 52 40 66 32 82Z"
        stroke="currentColor"
        strokeWidth="1.2"
        fill="currentColor"
        fillOpacity="0.06"
      />
      <path
        d="M52 62C42 48 44 32 58 24C66 36 64 52 52 62Z"
        stroke="currentColor"
        strokeWidth="1.2"
        fill="currentColor"
        fillOpacity="0.06"
      />
      <path
        d="M72 44C68 30 76 16 92 14C94 28 86 40 72 44Z"
        stroke="currentColor"
        strokeWidth="1.2"
        fill="currentColor"
        fillOpacity="0.06"
      />
      <path
        d="M44 74C58 78 72 72 78 58C64 56 50 62 44 74Z"
        stroke="currentColor"
        strokeWidth="1.2"
        fill="currentColor"
        fillOpacity="0.06"
      />
      <path
        d="M62 56C78 60 94 54 102 42C88 38 72 44 62 56Z"
        stroke="currentColor"
        strokeWidth="1.2"
        fill="currentColor"
        fillOpacity="0.06"
      />
    </svg>
  );
}

/** Delicate golden-tan sketched serving dome (cloche) watermark. */
export function ClocheSketch({ className = '' }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 140 96"
      fill="none"
      className={['pointer-events-none select-none', className].join(' ')}
      style={{ color: 'var(--g-botanical)' }}
    >
      <circle cx="70" cy="18" r="5" stroke="currentColor" strokeWidth="1.8" fill="currentColor" fillOpacity="0.18" />
      <path
        d="M24 68C24 41 44 23 70 23C96 23 116 41 116 68"
        stroke="currentColor"
        strokeWidth="1.9"
        fill="currentColor"
        fillOpacity="0.12"
      />
      <path
        d="M38 62C41 44 53 33 68 31"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        opacity="0.55"
      />
      <path d="M12 69H128" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      <path
        d="M16 74C30 82 110 82 124 74"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        fill="currentColor"
        fillOpacity="0.1"
      />
    </svg>
  );
}

/** Signature hand-drawn tapered curved orange underline swoosh. */
export function AccentSwoosh({ className = 'mx-auto mt-1.5 w-24' }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 120 12"
      fill="none"
      className={className}
      style={{ color: 'var(--brand-primary, var(--g-cta))' }}
    >
      <path
        d="M4 6.5C32 10.5 68 3.5 116 5.5"
        stroke="currentColor"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Tiny celebratory spark lines beside the confirmation checkmark / primary CTA. */
export function SparkLines({
  side = 'right',
  className = '',
}: {
  side?: 'left' | 'right';
  className?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 22 30"
      fill="none"
      className={['pointer-events-none select-none', className].join(' ')}
      style={{
        color: 'var(--brand-primary, var(--g-cta))',
        transform: side === 'left' ? 'scaleX(-1)' : undefined,
      }}
    >
      <path d="M4 9L14 3" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M6 15H19" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M4 21L14 27" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

/** Crisp deep forest-green cashier & counter POS icon for Checkout banner. */
export function CashierIcon({ className = 'size-11 shrink-0' }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 56 48"
      fill="none"
      className={className}
      style={{ color: 'var(--g-forest)' }}
    >
      <circle cx="21" cy="14" r="6.5" fill="currentColor" />
      <path
        d="M9 38V33C9 27.5 14 24 21 24C28 24 33 27.5 33 33V38H9Z"
        fill="currentColor"
      />
      <rect x="35" y="23" width="13" height="9.5" rx="2" fill="currentColor" />
      <rect x="37.5" y="25.5" width="8" height="4.5" rx="0.8" fill="var(--g-sage)" />
      <rect x="39.5" y="32.5" width="4" height="3" fill="currentColor" />
      <rect x="3" y="37" width="50" height="5" rx="2.5" fill="currentColor" />
    </svg>
  );
}

/** Subtle royal crown emblem for dark footer banner & checkout bottom flourish. */
export function CrownMark({ className = 'size-6' }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 40 30" fill="none" className={className}>
      <path
        d="M5 23L3 9L13 15L20 5L27 15L37 9L35 23H5Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
        fill="currentColor"
        fillOpacity="0.16"
      />
      <circle cx="20" cy="4" r="1.8" fill="currentColor" />
      <circle cx="3" cy="8" r="1.6" fill="currentColor" />
      <circle cx="37" cy="8" r="1.6" fill="currentColor" />
      <path d="M7 27H33" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

/** Crisp 15px outline icon matched automatically to any restaurant's category name. */
export function CategoryIcon({ name, active = false }: { name: string; active?: boolean }) {
  const key = name.trim().toLowerCase();
  const common = {
    'aria-hidden': true as const,
    width: 15,
    height: 15,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    className: 'shrink-0',
  };

  if (key === 'all') {
    return (
      <svg {...common} fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.2 : 0}>
        <circle cx="12" cy="6" r="1.5" />
        <path d="M4 16a8 8 0 0 1 16 0" strokeLinecap="round" />
        <path d="M2.5 18.5h19" strokeLinecap="round" />
      </svg>
    );
  }
  if (/starter|tandoor|appetiz|kebab|snack|chaat|grill|tikka|small/.test(key)) {
    return (
      <svg {...common}>
        <path
          d="M12 3c2.5 3.2 5 5.6 5 9.2A5 5 0 0 1 7 12.2C7 9.8 8.3 7.8 9.8 6c.2 1.7 1.1 2.7 2.2 3-.6-2.1-.6-4.1 0-6Z"
          strokeLinejoin="round"
        />
        <path d="M5 20h14" strokeLinecap="round" />
      </svg>
    );
  }
  if (/bread|naan|roti|paratha|kulcha|bun|toast|bakery/.test(key)) {
    return (
      <svg {...common}>
        <path
          d="M6 19v-7a4 4 0 0 1-1-7.8A6 6 0 0 1 12 4a6 6 0 0 1 7 .2A4 4 0 0 1 18 12v7a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 19Z"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (/drink|beverag|chai|tea|coffee|shake|lassi|juice|mocktail|cooler|bar/.test(key)) {
    return (
      <svg {...common}>
        <path d="M5 10h11v5a4.5 4.5 0 0 1-4.5 4.5h-2A4.5 4.5 0 0 1 5 15v-5Z" strokeLinejoin="round" />
        <path d="M16 11.5h2a2 2 0 0 1 0 4h-2" strokeLinecap="round" />
        <path d="M8.5 6.5c0-1 .8-1.5.8-2.5M12.5 6.5c0-1 .8-1.5.8-2.5" strokeLinecap="round" />
      </svg>
    );
  }
  if (/biryani|rice|pulao|bowl|thali|noodle|soup|combo/.test(key)) {
    return (
      <svg {...common}>
        <path d="M4 12h16a7 7 0 0 1-7 7h-2a7 7 0 0 1-7-7Z" strokeLinejoin="round" />
        <path d="M8 20h8M9 8c0-1 .6-1.4.6-2.4M12 8c0-1 .6-1.4.6-2.4M15 8c0-1 .6-1.4.6-2.4" strokeLinecap="round" />
      </svg>
    );
  }
  if (/dessert|sweet|mithai|cake|ice|pastry|brownie/.test(key)) {
    return (
      <svg {...common}>
        <path d="M4 19h16v-6.5c0-1-.8-1.8-1.8-1.8H5.8c-1 0-1.8.8-1.8 1.8V19Z" strokeLinejoin="round" />
        <path d="M4 14.5c2 1.2 4 1.2 6 0s4-1.2 6 0 2.5.8 4 0" strokeLinecap="round" />
        <path d="M12 10.7V7M12 5a1.2 1.2 0 1 0 0-.01" strokeLinecap="round" />
      </svg>
    );
  }
  // Main course / curries / default fork & knife
  return (
    <svg {...common}>
      <path d="M6 4v6a2.5 2.5 0 0 0 5 0V4M8.5 4v16" strokeLinecap="round" />
      <path d="M16.5 4c1.6 1.5 2 3.8 2 7h-2v9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Fork & knife brand-tinted heading icon used on Order Summary cards. */
export function UtensilsIcon({ className = 'size-5 shrink-0' }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      className={className}
      style={{ color: 'var(--brand-primary, var(--g-cta))' }}
    >
      <path d="M6 3v7a2.5 2.5 0 0 0 5 0V3M8.5 3v18" strokeLinecap="round" />
      <path d="M16.5 3c1.8 1.8 2.2 4.5 2.2 8h-2.2v10" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Chef hat heading icon used on Order Tracking card. */
export function ChefHatIcon({ className = 'size-5 shrink-0' }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      className={className}
      style={{ color: 'var(--brand-primary, var(--g-cta))' }}
    >
      <path
        d="M7 17v-3.2A4.2 4.2 0 0 1 7.5 5.7a4.6 4.6 0 0 1 9 0 4.2 4.2 0 0 1 .5 8.1V17"
        strokeLinejoin="round"
      />
      <rect x="6.5" y="16.5" width="11" height="3.5" rx="1" strokeLinejoin="round" />
    </svg>
  );
}

/** Circular restaurant avatar with monogram fallback (never shows broken image). */
export function VenueAvatar({
  name,
  logoUrl,
  size = 38,
}: {
  name?: string | null;
  logoUrl?: string | null;
  size?: number;
}) {
  const initials = (name ?? 'AD')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('') || 'AD';

  if (logoUrl) {
    return (
      <Image
        src={logoUrl}
        alt=""
        width={size}
        height={size}
        style={{ width: size, height: size }}
        className="shrink-0 rounded-full object-cover ring-1 ring-black/10"
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        backgroundColor: 'var(--g-forest)',
        color: 'var(--g-gold)',
      }}
      className="g-serif grid shrink-0 place-items-center rounded-full text-[13px] font-bold tracking-[0.02em] ring-1 ring-black/10"
    >
      {initials}
    </span>
  );
}

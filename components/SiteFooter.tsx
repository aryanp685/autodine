import Link from 'next/link';
import { BrandLockup } from '@/components/BrandMark';
import { CookieSettings } from '@/components/CookieSettings';
import { BRAND_SAME_AS, SITE_CONTACT } from '@/lib/site-contact';

/* ============================================================================
   The footer is the last thing a page says, so it says the same thing on every
   public screen. Screens that need a different line of small print pass one;
   nothing else about the shape changes, which is what keeps the language
   consistent as more screens are moved onto the premium styles.

   Server Component: no state, no client bundle.
   ========================================================================== */

const COLUMNS = [
  {
    title: 'Product',
    items: [
      { label: 'Overview', href: '/' },
      { label: 'How it works', href: '/#how' },
      { label: 'The screens', href: '/#screens' },
    ],
  },
  {
    title: 'Plans',
    items: [
      { label: 'Pricing', href: '/pricing' },
      { label: 'Sign in', href: '/login' },
      { label: 'Create account', href: '/signup' },
    ],
  },
  {
    /*
      Anchors above were wrong for a while -- /#flow and /#tour do not exist on
      the page, so three of the footer's links scrolled nowhere. They now match
      the section ids in HomeScreen, and a link to a page that does not exist is
      worse than no link at all, so the two below point at real routes.
    */
    title: 'Reading',
    items: [
      { label: 'Privacy', href: '/privacy' },
      { label: 'Terms', href: '/terms' },
      { label: 'Cookies', href: '/cookies' },
    ],
  },
];

type Props = {
  note?: string;
  scope?: string;
  fineLeft?: string;
  fineRight?: string;
  address?: string;
  phone?: string;
};

export function SiteFooter({
  note = 'Table QR ordering and restaurant operations, built around the service a restaurant actually runs.',
  scope = 'QR ordering, kitchen and counter — ready for service.',
  fineLeft = `${SITE_CONTACT.line} · ${SITE_CONTACT.contactLine}`,
  fineRight = 'Built for Indian restaurants',
  address,
  phone,
}: Props = {}) {
  const contact = [address, phone].filter(Boolean).join(' · ');
  return (
    <footer className="bg-[linear-gradient(180deg,#FBF8F2_0%,#F6EFE3_32%,#EFE5D4_100%)] text-cream">
      <div className="mx-auto w-full max-w-[1180px] px-5 pt-20 pb-10 sm:px-8">
        <div className="grid gap-10 border-t border-[#E6DAC6]/80 pt-12 md:grid-cols-[1.6fr_1fr_1fr_1.2fr]">
          <div>
            <div className="text-cream">
              <BrandLockup variant="stacked" height={78} />
            </div>
            <p className="mt-4 max-w-[38ch] text-[13px] leading-[1.6] text-mute">{note}</p>
            {contact && (
              <p className="mt-3 max-w-[38ch] text-[13px] leading-[1.6] text-mute">{contact}</p>
            )}
          </div>

          {COLUMNS.map((col) => (
            <div key={col.title}>
              <p className="text-[10.5px] font-semibold tracking-[0.12em] text-mute-dim uppercase">
                {col.title}
              </p>
              <ul className="mt-3 flex flex-col gap-2 text-[13px] text-mute">
                {col.items.map((item) => (
                  <li key={item.label}>
                    <Link href={item.href} className="transition-colors hover:text-[#C95D0A]">
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}

          <div>
            <p className="text-[10.5px] font-semibold tracking-[0.12em] text-mute-dim uppercase">Scope</p>
            <p className="mt-3 max-w-[30ch] text-[13px] leading-[1.6] text-mute">{scope}</p>
            {/*
              The same official profiles the Organization JSON-LD publishes as
              `sameAs`. Google's AI cross-references third-party pages before it
              describes a brand, and a linked profile is what ties the brand's
              identity together.
            */}
            {BRAND_SAME_AS.length > 0 && (
              <ul className="mt-4 flex flex-col gap-2 text-[13px] text-mute">
                {BRAND_SAME_AS.map((url) => (
                  <li key={url}>
                    <a
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      className="transition-colors hover:text-[#C95D0A]"
                    >
                      {new URL(url).hostname.replace(/^www\./, '')}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="mt-14 flex flex-wrap items-center justify-between gap-2 border-t border-[#E4D7C2] pt-5 text-[11px] tracking-[0.02em] text-mute-dim">
          <span>{fineLeft}</span>
          <CookieSettings />
          <span>{fineRight}</span>
        </div>

        {/* The wordmark, drawn at the scale of a sign rather than set as a
            heading: it is the last mark on the page, not another title. */}
        <div
          aria-hidden="true"
          className="mt-8 text-[clamp(46px,11vw,132px)] leading-[0.8] font-semibold tracking-[-0.045em] text-[#172B23]/[0.06] select-none"
        >
          AutoDine
        </div>
      </div>
    </footer>
  );
}

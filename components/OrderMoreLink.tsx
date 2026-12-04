'use client';

import Link from 'next/link';
import { useOptionalCart } from '@/components/CartProvider';

/** Keep the placed-order CTA inert until its just-used cart is cleared. */
export function OrderMoreLink({
  href,
  waitForEmptyCart = false,
}: {
  href: string;
  waitForEmptyCart?: boolean;
}) {
  const cart = useOptionalCart();
  const ready = !waitForEmptyCart || !cart || (cart.ready && cart.count === 0);
  const className =
    'g-outline-cta mx-auto flex h-12 w-full max-w-[300px] items-center justify-center gap-2 rounded-full px-6 text-[14.5px] font-bold';

  if (!ready) {
    return (
      <button
        type="button"
        disabled
        aria-busy="true"
        data-order-more-ready="false"
        className={`${className} cursor-wait opacity-65`}
      >
        Preparing your next order…
      </button>
    );
  }

  return (
    <Link href={href} data-order-more-ready="true" className={className}>
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.1" aria-hidden="true">
        <path d="M4 10.5L12 4l8 6.5V19a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19v-8.5Z" strokeLinejoin="round" />
        <path d="M9.5 20.5V14h5v6.5" strokeLinejoin="round" />
      </svg>
      <span>Order something else</span>
    </Link>
  );
}

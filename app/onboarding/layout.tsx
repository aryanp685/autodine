import type { ReactNode } from 'react';
import Link from 'next/link';

import { BrandLockup } from '@/components/BrandMark';

/**
 * The setup frame.
 *
 * `/onboarding` deliberately sits OUTSIDE the `(staff)` group. This is the first
 * run -- before there is a menu, a table or a number to look at -- so the rail,
 * the bell and the counter screens have nothing to say yet, and each of them is
 * another control competing with the one action the wizard is asking for. The
 * owner sees the brand and the current step; the only control on the page is
 * the one the step offers.
 *
 * Nothing here authorises anybody. The page still resolves the caller's
 * restaurant through `getStaffContext()` and sends an already-onboarded owner to
 * the dashboard; this layout only draws the frame around it.
 */
export default function OnboardingLayout({ children }: { children: ReactNode }) {
  return (
    <div
      data-surface="owner"
      className="flex min-h-dvh flex-col bg-[var(--p-paper)] text-[color:var(--p-ink)]"
    >
      <div className="mx-auto flex w-full max-w-3xl items-center px-4 pt-5 sm:px-6 sm:pt-7">
        <Link
          href="/"
          aria-label="AutoDine"
          className="inline-flex items-center rounded-[13px] transition-opacity duration-150 hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--p-accent)]"
        >
          <BrandLockup height={26} />
        </Link>
      </div>

      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-4 pt-6 pb-[max(4rem,env(safe-area-inset-bottom))] sm:px-6 sm:pt-8">
        {children}
      </main>
    </div>
  );
}

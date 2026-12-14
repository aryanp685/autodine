'use client';

/**
 * What a break in a page looks like.
 *
 * Without this, a thrown error in any route renders Next's built-in screen:
 * black on white, system font, and a stack-trace-shaped void where the product
 * should be. That is the worst moment to look like a different application —
 * a manager whose dashboard failed needs to know whether the kitchen is still
 * running and how to get back, not how to read a React stack.
 *
 * Two deliberate things here:
 *
 *   - `reset()` retries the render. React unmounts and remounts the segment, so
 *     a temporary failure (a dropped request, a database that blinked) is one
 *     tap from working again, rather than a reload of the whole app.
 *   - it says what still works. Prep and payment are recorded on the server;
 *     a client crash does not lose an order that has already been written, and
 *     saying so stops somebody re-entering an order they think is gone.
 *
 * Keep this recovery surface static and dependency-light. The boundary is
 * included in every route's client manifest; importing GuestNote here would
 * also ship its MotionBits/framer-motion dependency to the cashier and other
 * staff routes, where it is never used.
 */
export default function AppError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div data-flow-root="" className="flex min-h-dvh flex-col text-gink">
      <header data-flow-chrome="header" className="sticky top-0 z-20">
        <div className="mx-auto flex h-14 w-full max-w-[620px] items-center gap-4 px-5">
          <a href="/" className="text-[12.5px] font-semibold tracking-[0.16em] text-gink uppercase">
            AutoDine
          </a>
        </div>
      </header>

      <main data-gnote-body="" className="mx-auto w-full max-w-[620px] flex-1 px-5 py-12">
        <p data-gnote-eyebrow="" className="g-eyebrow">Something went wrong</p>
        <h1 className="g-display mt-2.5 text-[30px]">This screen could not load</h1>
        <div className="mt-4 text-[14.5px] leading-[1.6] text-gink-64">
          <p className="max-w-[54ch]">
            The page hit an error while it was being built. It is usually a dropped connection or a
            momentary database hiccup, and trying again is often enough.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              data-gnote-cta="primary"
              className="inline-flex h-11 items-center justify-center rounded-full px-5 text-[13px] font-semibold transition active:scale-[0.99] g-primary"
              onClick={() => reset()}
            >
              Try again
            </button>
            <a
              href="/dashboard"
              data-gnote-cta="quiet"
              className="inline-flex h-11 items-center justify-center rounded-full px-5 text-[13px] font-semibold transition active:scale-[0.99] g-quiet"
            >
              Back to the dashboard
            </a>
          </div>
        </div>
        <hr className="mt-8 mb-3 border-hair" />
        <p className="text-[12px] leading-[1.6] text-gink-46 [&_a]:font-medium [&_a]:text-gink-64 [&_a]:underline [&_a]:underline-offset-2">
          Nothing already recorded is lost — orders, payments and menu changes are written on the
          server, not in this tab. Reloading or opening another screen is safe.
        </p>
      </main>
    </div>
  );
}

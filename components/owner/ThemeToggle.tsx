'use client';

import { useEffect, useState } from 'react';

/**
 * The owner surface's day/night switch.
 *
 * The mode is the `ad-owner-mode` cookie, read on the server by the staff
 * layout and put on the owner surface as `data-owner-mode`, so the whole token
 * block in globals.css flips at once, nothing flashes on first paint, and no
 * component knows dark mode exists. This control only writes the cookie and
 * flips the attribute for the running page.
 */
const COOKIE = 'ad-owner-mode';

function SunIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4" />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" />
    </svg>
  );
}

export function ThemeToggle() {
  const [mode, setMode] = useState<'light' | 'dark' | null>(null);

  /* First render reads the document only -- never the cookie during SSR --
     so the server HTML and the first client paint agree. */
  useEffect(() => {
    setMode(
      document.querySelector<HTMLElement>('[data-surface="owner"]')?.dataset.ownerMode === 'dark'
        ? 'dark'
        : 'light',
    );
  }, []);

  function toggle() {
    const next = document.documentElement.dataset.ownerMode === 'dark' ? 'light' : 'dark';
    /* Flip the running page at once... */
    const surface = document.querySelector<HTMLElement>('[data-surface="owner"]');
    if (surface) {
      if (next === 'dark') surface.dataset.ownerMode = 'dark';
      else delete surface.dataset.ownerMode;
    }
    /* ...and remember the choice for the next full page load. */
    document.cookie = `${COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    setMode(next);
  }

  const dark = mode === 'dark';

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={dark}
      aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={dark ? 'Light mode' : 'Dark mode'}
      className="grid size-8 place-items-center rounded-full border border-hair bg-card text-gink-62 transition-colors duration-150 ease-[var(--o-ease)] hover:bg-[color-mix(in_oklab,var(--p-ink)_6%,transparent)] hover:text-gink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--p-accent)] active:scale-95 [&_svg]:size-[15px]"
    >
      {/* Rendered only after hydration knows the mode, so the icon never
          flashes the wrong way on first paint. */}
      {mode === null ? null : dark ? <SunIcon /> : <MoonIcon />}
    </button>
  );
}

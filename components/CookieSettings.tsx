'use client';

/**
 * The way back to the consent choice after the banner has been answered.
 *
 * The banner shows once and then stays out of the way, so without an entry
 * point a visitor could never withdraw a grant without clearing browser
 * storage. This button is that entry point: it opens the banner again (via a
 * window event the provider listens for) and shows the choice currently stored
 * on this device.
 *
 * It renders the button on the server and fills in the status after mount, so
 * the footer markup never differs between the server and the first client
 * render.
 */

import { useCallback, useEffect, useState } from 'react';
import { CONSENT_CHANGED_EVENT, CONSENT_OPEN_EVENT } from '@/lib/consent-constants';
import { readConsent, type ConsentState } from '@/lib/analytics-consent';

type Props = {
  variant?: 'footer' | 'inline';
  className?: string;
};

const statusLine = (state: ConsentState | null): string => {
  if (!state) return 'Not decided yet';
  const label = state.analytics ? 'Analytics cookies allowed' : 'Analytics cookies off';
  const when = new Date(state.decidedAt);
  const date = Number.isNaN(when.getTime())
    ? ''
    : new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }).format(when);
  return date ? `${label} · ${date}` : label;
};

export function CookieSettings({ variant = 'footer', className = '' }: Props) {
  // undefined = not read yet (server render), null = read, no choice stored.
  const [state, setState] = useState<ConsentState | null | undefined>(undefined);

  const read = useCallback(() => {
    setState(readConsent());
  }, []);

  useEffect(() => {
    read();
    window.addEventListener(CONSENT_CHANGED_EVENT, read);
    window.addEventListener('storage', read);
    return () => {
      window.removeEventListener(CONSENT_CHANGED_EVENT, read);
      window.removeEventListener('storage', read);
    };
  }, [read]);

  const open = () => window.dispatchEvent(new Event(CONSENT_OPEN_EVENT));

  if (variant === 'inline') {
    return (
      <div className={`rounded-xl border border-[#E3D7C4] bg-[#FFFCF6] p-4 ${className}`}>
        <p className="m-0 text-[13px] font-semibold text-[#102E24]">Your choice on this device</p>
        <p className="mt-1 mb-3 text-[13px] leading-relaxed text-[#3F4E47]" data-consent-status>
          {state === undefined ? 'Reading your saved choice…' : statusLine(state)}
        </p>
        <button
          type="button"
          onClick={open}
          className="inline-flex min-h-[44px] items-center rounded-full bg-[#B4530F] px-5 text-[13px] font-semibold text-white transition-colors hover:bg-[#9C4409] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B4530F]"
        >
          Change cookie choice
        </button>
      </div>
    );
  }

  return (
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 ${className}`}>
      <button
        type="button"
        onClick={open}
        className="inline-flex min-h-[44px] items-center rounded-lg text-[12.5px] font-medium text-[#4A4038] underline decoration-[#C9B79E] underline-offset-4 transition-colors hover:text-[#B4530F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B4530F]"
      >
        Cookie settings
      </button>
      <span className="text-[11.5px] text-[#6B5F52]" data-consent-status>
        {state === undefined ? '' : statusLine(state)}
      </span>
    </div>
  );
}

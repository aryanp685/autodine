import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import CookiesPage from './page';
import {
  CONSENT_MAX_AGE_SECONDS,
  CONSENT_POLICY_VERSION,
} from '@/lib/consent-constants';

/**
 * The Cookie Policy page is a Server Component and it prints the consent
 * lifetime. Reading that number from `lib/analytics-consent.ts` (a
 * `'use client'` module) hands the server a client reference, so the page
 * rendered "NaN months". This pins the plain number and the absence of NaN.
 */

describe('Cookie Policy page', () => {
  it('states the consent lifetime instead of NaN', () => {
    const html = renderToStaticMarkup(<CookiesPage />);
    expect(html).not.toContain('NaN');
    expect(html).toContain('6 months');
  });

  it('derives the printed lifetime from the shared constant', () => {
    const months = Math.round(CONSENT_MAX_AGE_SECONDS / (60 * 60 * 24 * 30));
    expect(months).toBe(6);
    expect(CONSENT_POLICY_VERSION).toBe(1);
  });

  it('offers a control that changes the stored choice', () => {
    const html = renderToStaticMarkup(<CookiesPage />);
    expect(html).toContain('Change cookie choice');
    expect(html).toContain('Your choice on this device');
  });

  it('does not claim a payment provider is active on the public site', () => {
    const html = renderToStaticMarkup(<CookiesPage />);
    expect(html).toContain('Paid AutoDine subscription checkout is currently unavailable');
    expect(html).toContain('does not load a payment provider for subscription purchases');
    expect(html).not.toContain('Cashfree');
  });
});

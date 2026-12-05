import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

/**
 * Sign in and sign up.
 *
 * WHAT THIS GUARDS
 *
 * These are the first screens a returning owner sees and the last screens in
 * the product still wearing the marketing-era two-column layout: a legacy bar,
 * a form card beside three bordered cards of preview copy. They now share one
 * shell — the form gets the column, the honest notes sit under it.
 *
 * The claims pinned here are the ones a signup page is tempted to overstate:
 * that no card is taken, that no trial is counting down, and that nothing is
 * charged. They are true of this build and they are the reason somebody
 * decides to try it.
 *
 * The consent box is asserted to be UNchecked in the markup: a pre-ticked box
 * is not valid consent under India's DPDP Act.
 */

vi.mock('@/app/auth/actions', () => ({
  signInAction: () => Promise.resolve(),
  signUpAction: () => Promise.resolve(),
  requestPasswordResetAction: () => Promise.resolve(),
  updatePasswordAction: () => Promise.resolve(),
}));

import { LoginScreen } from './LoginScreen';
import { SignupScreen } from './SignupScreen';

describe('sign in', () => {
  const html = renderToStaticMarkup(<LoginScreen />);

  it('keeps the sign-in form focused with a separate desktop overview', () => {
    expect(html).toMatch(/Sign in to your\s*<(?:em|span)[^>]*>restaurant<\/(?:em|span)>/);
    expect(html).toContain('name="email"');
    expect(html).toContain('name="password"');
    expect(html).toContain('type="submit"');
    // The old shell: a marketing bar and a two-column split with a form card
    // beside a stack of aside cards.
    expect(html).not.toContain('pg__bar');
    expect(html).not.toContain('pg__asideCard');
    // One shell, one card, focused without extra guidance copy.
    expect(html).toContain('data-auth-shell');
    expect(html).not.toContain('Before you sign in');
    expect(html).toContain('Restaurant workspace overview');
    expect(html).toContain('autoComplete="current-password"');
  });

  it('keeps the recovery route next to the password field', () => {
    expect(html).toContain('href="/forgot-password"');
    expect(html).toContain('Reset your password');
  });

  it('keeps sign-in concise without extra preview promises', () => {
    expect(html).toContain('Sign in to your');
    expect(html).not.toContain('Plans are not on sale');
    expect(html).not.toContain('preview');
  });

  it('carries the requested destination through the form', () => {
    const withNext = renderToStaticMarkup(<LoginScreen next="/dashboard/settings" />);
    expect(withNext).toContain('name="next"');
    expect(withNext).toContain('value="/dashboard/settings"');
  });
});

describe('sign up', () => {
  const html = renderToStaticMarkup(<SignupScreen />);

  it('asks for the restaurant name, because the account is one', () => {
    expect(html).toContain('Restaurant setup overview');
    expect(html).toContain('href="/privacy"');
    expect(html).toContain('href="/terms"');
    expect(html).toContain('Mobile number (optional)');
    expect(html).toContain('type="tel"');
    expect(html).toContain('name="restaurantName"');
    expect(html).toContain('name="fullName"');
    expect(html).toContain('name="email"');
    expect(html).toContain('name="password"');
  });

  it('enforces the same password length as the reset form', () => {
    expect(html).toContain('minLength="10"');
    expect(html).toContain('At least 10 characters');
  });

  it('renders the warm chef-scene shell and bottom trust pillars', () => {
    expect(html).toContain('Restaurant setup overview');
    expect(html).toContain('Build a Smarter');
    expect(html).toContain('Restaurant Business');
    expect(html).toContain('data-auth-trust-bar');
    expect(html).toContain('Fast Setup');
    expect(html).toContain('Secure &amp; Reliable');
    expect(html).toContain('Dedicated Support');
    expect(html).toContain('Trusted by Restaurants');
  });

  it('does not pre-tick consent', () => {
    expect(html).toContain('name="agree"');
    expect(html.match(/<input[^>]*name="agree"[^>]*>/)?.[0]).toContain('required=""');
    expect(html).not.toMatch(/name="agree"[^>]*checked/);
    expect(html).not.toMatch(/checked[^>]*name="agree"/);
  });

  it('promises nothing that is not connected', () => {
    expect(html).toContain('21-day free trial. No card required.');
    expect(html).not.toContain('seven-day trial');
    expect(html).not.toContain('no trial is being enforced');
    expect(html).not.toContain('preview');
    // Google is connected by app/auth/google-actions.ts, so the page may offer
    // it. Microsoft has no path, and a greyed-out logo would be the same
    // promise without the working route behind it.
    expect(html).toContain('Continue with Google');
    expect(html).not.toContain('Continue with Microsoft');
    expect(html).toContain('data-auth-card');
    expect(html).toContain('text-white');
  });
});

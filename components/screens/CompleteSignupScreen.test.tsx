import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

/**
 * WHAT THIS GUARDS
 *
 * The screen that creates a workspace from a Google identity has three jobs
 * that are easy to lose in a redesign:
 *
 * 1. The name Google gave us is a prefill, not a lock -- the field is editable
 *    and carries the value in its markup.
 * 2. The restaurant name is asked for, never invented. It becomes the guest
 *    menu's title and its link.
 * 3. The DPDP consent box is NOT pre-ticked. Google verified the mailbox, not
 *    the agreement.
 */

vi.mock('@/app/auth/google-actions', () => ({
  completeGoogleSignupAction: () => Promise.resolve(),
}));
vi.mock('@/app/auth/actions', () => ({
  signOutAction: () => Promise.resolve(),
}));

import { CompleteSignupScreen } from './CompleteSignupScreen';
import { TRIAL_DAYS } from '@/lib/trial';

const html = renderToStaticMarkup(
  <CompleteSignupScreen fullName="Aryan Patel" email="aryan@example.com" />,
);

describe('CompleteSignupScreen', () => {
  it('prefills the Google name without hiding it', () => {
    expect(html).toContain('value="Aryan Patel"');
    expect(html).toContain('name="fullName"');
  });

  it('asks for the restaurant name instead of guessing one', () => {
    expect(html).toContain('name="restaurantName"');
    expect(html).toContain('Restaurant Name');
  });

  it('shows which identity is being set up', () => {
    expect(html).toContain('aryan@example.com');
  });

  it('leaves the consent box unchecked and required', () => {
    const checkbox = html.match(/<input[^>]*name="agree"[^>]*>/)?.[0] ?? '';
    expect(checkbox).toContain('type="checkbox"');
    expect(checkbox).toContain('required');
    expect(checkbox).not.toContain('checked');
  });

  it('offers a way out of the wrong Google account', () => {
    expect(html).toContain('Use a different Google account');
  });

  it('states the trial length from the plan constants', () => {
    expect(html).toContain(`${TRIAL_DAYS}-day free trial starts today. No card required.`);
  });
});

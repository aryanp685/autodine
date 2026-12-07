import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

/**
 * WHAT THIS GUARDS
 *
 * Two things about the Google button that are invisible until they break:
 *
 * 1. It is a real form posting to the server action, and it carries `mode` --
 *    without it a failed sign-up hands the owner back to /login, which then
 *    says "Sign in" to someone who was trying to create an account.
 * 2. The divider says which way email goes. The signup page must not look like
 *    the Google path already ticked the DPDP consent box: that consent is
 *    asked on /signup/complete, after Google says who they are.
 */

vi.mock('@/app/auth/google-actions', () => ({
  signInWithGoogleAction: () => Promise.resolve(),
  completeGoogleSignupAction: () => Promise.resolve(),
}));

import { AuthOrDivider, GoogleAuthButton } from './GoogleAuthButton';

describe('GoogleAuthButton', () => {
  it('posts the mode so a failure returns to the right page', () => {
    const signup = renderToStaticMarkup(<GoogleAuthButton mode="signup" />);
    expect(signup).toContain('<form');
    expect(signup).toContain('name="mode" value="signup"');
    expect(signup).toContain('Continue with Google');
    expect(signup).toContain('type="submit"');

    const signin = renderToStaticMarkup(<GoogleAuthButton mode="signin" />);
    expect(signin).toContain('name="mode" value="signin"');
  });

  it('keeps the destination through the round trip', () => {
    const html = renderToStaticMarkup(<GoogleAuthButton mode="signin" next="/dashboard/reports" />);
    expect(html).toContain('name="next" value="/dashboard/reports"');

    // No destination means no hidden field at all.
    expect(renderToStaticMarkup(<GoogleAuthButton mode="signin" />)).not.toContain('name="next"');
  });

  it('meets the 44px touch target and announces its state', () => {
    const html = renderToStaticMarkup(<GoogleAuthButton mode="signup" />);
    expect(html).toContain('min-h-11');
    expect(html).toContain('aria-busy="false"');
    expect(html).toContain('focus-visible:outline');
  });

  it('labels the divider for assistive tech', () => {
    const html = renderToStaticMarkup(<AuthOrDivider />);
    expect(html).toContain('role="separator"');
    expect(html).toContain('or continue with email');
  });
});

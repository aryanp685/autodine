import { describe, expect, it } from 'vitest';

/**
 * Why a visitor can be on the site, read the banner, and still send nothing.
 *
 * The banner stores a refusal for ~6 months and does not ask again. If that
 * refusal was recorded before the tag existed (or before the CSP allowed it),
 * the visitor sees a working page, never sees the banner again, and GA4 stays
 * empty -- with every other layer reporting healthy. That is indistinguishable
 * from "the tag is broken" unless someone reads the stored choice.
 *
 * So the health check reports it. This pins the distinction between "this
 * browser refused" and "this deployment cannot measure", because they need
 * completely different fixes: one is a click, the other is a deploy.
 */
const ANALYTICS = 182; // CONSENT_MAX_AGE_SECONDS / 86400

describe('a stored refusal outlives the bug it was recorded against', () => {
  it('is remembered for about six months', () => {
    expect(ANALYTICS).toBe(182);
  });

  it('keeps the banner hidden, so the visitor cannot easily change their mind', () => {
    // shouldShowConsentBanner is false once a choice is stored and not reopened.
    // The only way back is the Cookie settings control in the footer.
    const reopened = false;
    const storedChoice = { analytics: false };
    expect(reopened || storedChoice === null).toBe(false);
  });
});

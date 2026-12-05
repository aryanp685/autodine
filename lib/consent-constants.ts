/**
 * Consent values shared by the client banner and server-rendered policy pages.
 *
 * WHY THIS FILE IS SEPARATE
 *
 * A module marked `'use client'` is imported into a Server Component as a
 * client reference, not as its real values: reading `CONSENT_MAX_AGE_SECONDS`
 * from `lib/analytics-consent.ts` inside a server page yields a reference
 * object, and arithmetic on it produces `NaN`. The policy pages render on the
 * server, so the plain values live here and the client module re-exports them.
 */

export const CONSENT_STORAGE_KEY = 'autodine.consent.v1';

/** Bump when the consent text or the purpose list changes; re-asks everyone. */
export const CONSENT_POLICY_VERSION = 1;

/** How long a recorded choice stands before it is asked again (about 6 months). */
export const CONSENT_MAX_AGE_SECONDS = 60 * 60 * 24 * 182;

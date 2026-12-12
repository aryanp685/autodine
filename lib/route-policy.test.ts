import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { isProtectedAppPath, isPublicPath } from '@/lib/route-policy';

/**
 * The owner's rule is "no screen without signing in". These tests hold the
 * fail-closed default to the pages that actually exist: every `page.tsx` on
 * disk is either on the guest list below or behind the session gate. A screen
 * added without a decision is private, which is the safe side -- and a public
 * prefix that grows too broad (so a staff screen becomes reachable) fails here.
 */

const APP_DIR = 'app';

function pages(dir: string, prefix = ''): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      // Route groups are not part of the URL.
      const segment = entry.name.startsWith('(') ? '' : `/${entry.name}`;
      found.push(...pages(full, prefix + segment));
    } else if (entry.name === 'page.tsx') {
      found.push(prefix === '' ? '/' : prefix);
    }
  }
  return found;
}

/** A URL for a route pattern: dynamic segments get a sample value. */
function samplePath(route: string): string {
  return route.replace(/\[[^\]]+\]/g, 'sample').replace(/\/$/, '') || '/';
}

/** Screens a signed-out visitor may open, as decided in lib/route-policy.ts. */
const GUEST_ROUTES = [
  '/',
  '/login',
  '/forgot-password',
  '/reset-password',
  '/signup',
  '/signup/confirmation-pending',
  '/pricing',
  '/terms',
  '/privacy',
  '/cookies',
  '/design',
  '/demo/menu',
  '/menu',
  '/menu/cart',
  '/menu/checkout',
  '/menu/item',
  '/menu/order',
  '/menu/orders',
  '/join',
  '/join/[code]',
  '/t/[token]/code',
  '/t/problem',
  '/receipt-share/[token]',
  // Diagnostics. Public because they exist to answer a question a signed-out
  // visitor is already asking (why am I not being measured, can this page even
  // rank), and they read no database. Both are noindex, nofollow.
  '/debug/analytics',
  '/debug/seo',
  // Public to reach, but it answers only to a request carrying ADMIN_SECRET:
  // the page renders its "send one message" control regardless, while the API
  // behind it refuses without the token. Listed here because the *screen* is
  // not a staff screen, not because its data is open.
  '/debug/email',
];

const allPages = pages(APP_DIR);

describe('every screen needs a session unless it is on the guest list', () => {
  it('finds the pages on disk', () => {
    expect(allPages).toContain('/dashboard');
    expect(allPages).toContain('/onboarding');
    expect(allPages).toContain('/admin/renew-trial');
  });

  it('has a guest list that matches real pages, so a stale entry cannot hide', () => {
    for (const route of GUEST_ROUTES) {
      expect(allPages, `${route} is listed as public but no page exists`).toContain(route);
    }
  });

  it.each(allPages.filter((route) => !GUEST_ROUTES.includes(route)))(
    'sends a signed-out visitor at %s to the login page',
    (route) => {
      const path = samplePath(route);
      expect(isProtectedAppPath(path)).toBe(true);
      expect(isPublicPath(path)).toBe(false);
    },
  );

  it.each(GUEST_ROUTES)('leaves the guest screen %s open', (route) => {
    expect(isPublicPath(samplePath(route))).toBe(true);
  });

  it('keeps files out of the gate so a landing page can load its images', () => {
    expect(isPublicPath('/food.jpg')).toBe(true);
    expect(isPublicPath('/brand/logo.svg')).toBe(true);
    expect(isPublicPath('/robots.txt')).toBe(true);
  });

  it('treats the landing page as its own case, not a guarded screen', () => {
    expect(isPublicPath('/')).toBe(true);
    expect(isProtectedAppPath('/')).toBe(false);
  });
});

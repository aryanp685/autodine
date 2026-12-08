import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Which routes a crawler is allowed to index, pinned.
 *
 * `robots.txt` is a request, not a rule: a page that is merely disallowed can
 * still be indexed when something links to it. Every screen behind a session,
 * a guest token, or a signup flow therefore also needs `robots: { index: false }`
 * in its own metadata. This walks the app directory and fails when a new
 * private screen is added without it -- the check that would have caught
 * /login, /signup, /forgot-password and the guest menu pages.
 */
const APP = path.resolve(import.meta.dirname);

/** The only routes intended for search engines, by path from `app/`. */
const PUBLIC_PAGES = new Set([
  'page.tsx', // /
  'pricing/page.tsx',
  'terms/page.tsx',
  'privacy/page.tsx',
  'cookies/page.tsx',
  'demo/menu/page.tsx', // the public, read-only sample menu
]);

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (entry === 'page.tsx' || entry === 'page.ts') out.push(path.relative(APP, full));
  }
  return out;
}

const pageFiles = walk(APP).map((file) => file.split(path.sep).join('/'));

const NOINDEX = /robots:\s*\{\s*index:\s*false/;

/**
 * Whether a page is noindexed, directly or by a layout above it.
 *
 * A client component cannot export metadata, so its segment layout carries the
 * directive instead (app/admin/renew-trial). Walking up to `app/` covers that
 * without special cases, and stops at the root layout -- which must never be
 * noindex, or the whole site disappears from search.
 */
function isNoindexed(pageFile: string): boolean {
  if (NOINDEX.test(readFileSync(path.join(APP, pageFile), 'utf8'))) return true;

  let dir = path.dirname(pageFile);
  while (dir !== '.' && dir !== '' && dir !== path.sep) {
    for (const name of ['layout.tsx', 'layout.ts']) {
      const candidate = path.join(APP, dir, name);
      try {
        if (NOINDEX.test(readFileSync(candidate, 'utf8'))) return true;
      } catch {
        // no layout at this level
      }
    }
    dir = path.dirname(dir);
  }
  return false;
}

describe('route indexability', () => {
  it('finds the pages it is meant to check', () => {
    expect(pageFiles.length).toBeGreaterThan(20);
    for (const page of PUBLIC_PAGES) expect(pageFiles, `${page} moved or was deleted`).toContain(page);
  });

  it('marks every private page noindex in its own metadata', () => {
    const offenders = pageFiles
      .filter((file) => !PUBLIC_PAGES.has(file))
      .filter((file) => !isNoindexed(file));

    expect(
      offenders,
      `These routes can be indexed. Add \`robots: { index: false }\` to their metadata, ` +
        `or add the page to PUBLIC_PAGES if it is genuinely public:\n  ${offenders.join('\n  ')}`,
    ).toEqual([]);
  });

  it('keeps the public pages free of a noindex directive', () => {
    for (const page of PUBLIC_PAGES) {
      const source = readFileSync(path.join(APP, page), 'utf8');
      expect(source, `${page} is in PUBLIC_PAGES but noindexes itself`).not.toMatch(/index:\s*false/);
    }
  });
});

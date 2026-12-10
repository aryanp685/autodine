import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * Title and description lengths, for the pages a search result shows.
 *
 * Two of them shipped at lengths that guaranteed they would never win a click:
 * /pricing had an 18-character title ("Pricing · AutoDine") where the result
 * allows ~60, and a 108-character description where Google shows ~155. Neither
 * is a bug any test would catch by rendering the page -- the tags are correct,
 * they are just empty of the words the page should rank for.
 *
 * Only the marketing pages are checked. An app screen's title is a tab label,
 * not a search result, and demanding 50 characters of it would be noise.
 */

const MARKETING_PAGES = [
  'app/page.tsx',
  'app/pricing/page.tsx',
  'app/terms/page.tsx',
  'app/privacy/page.tsx',
  'app/cookies/page.tsx',
];

/** Resolve a title/description built from template literals into its literal parts. */
function literalLength(source: string, field: 'title' | 'description'): number | null {
  // Prefer an explicit string; fall back to the longest template literal.
  const quoted = source.match(new RegExp(`${field}:\\s*'([^']*)'`));
  if (quoted?.[1] !== undefined) return quoted[1].length;
  const templates = [...source.matchAll(new RegExp(`${field}:\\s*\`([^\`]*)\``, 'g'))].map(
    (m) => m[1] ?? '',
  );
  if (templates.length === 0) return null;
  // Template literals interpolate prices; count the ${...} as its longest value.
  return Math.max(
    ...templates.map((t) => t.replace(/\$\{[^}]*\}/g, '₹1,999').length),
  );
}

describe('marketing page metadata lengths', () => {
  for (const page of MARKETING_PAGES) {
    const source = readFileSync(path.join(process.cwd(), page), 'utf8');

    it(`${page} has a title worth a search result`, () => {
      const length = literalLength(source, 'title');
      if (length === null) return; // inherited from the layout, which is 54
      expect(length, `${page} title is ${length} characters`).toBeGreaterThanOrEqual(30);
      expect(length, `${page} title is ${length} characters`).toBeLessThanOrEqual(65);
    });

    it(`${page} has a description Google will not truncate`, () => {
      const length = literalLength(source, 'description');
      if (length === null) return;
      expect(length, `${page} description is ${length} characters`).toBeGreaterThanOrEqual(120);
      expect(length, `${page} description is ${length} characters`).toBeLessThanOrEqual(165);
    });
  }
});

describe('page titles are unique', () => {
  it('no two public pages share a title', () => {
    const titles = new Map<string, string>();
    for (const page of MARKETING_PAGES) {
      const source = readFileSync(path.join(process.cwd(), page), 'utf8');
      const match = source.match(/title:\s*'([^']*)'/) ?? source.match(/title:\s*`([^`]*)`/);
      const title = match?.[1];
      if (!title) continue;
      const previous = titles.get(title);
      expect(previous, `${page} and ${previous} share the title "${title}"`).toBeUndefined();
      titles.set(title, page);
    }
  });
});

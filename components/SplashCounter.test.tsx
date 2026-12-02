import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { SplashCounter } from './SplashCounter';

/**
 * The reported bug: on a phone, tapping a screen while the splash was counting
 * did nothing, because the opaque veil was the top hit target for every tap.
 *
 * jsdom is not available to this suite (the environment is `node`), and the
 * behaviour that failed is hit-testing anyway -- what a browser decides a tap
 * lands on. So this checks the two things that make the veil untappable and
 * short-lived: the markup it is sent with, and the listeners it registers.
 */

const markup = renderToStaticMarkup(<SplashCounter force />);

const source = readFileSync(join(process.cwd(), 'components/SplashCounter.tsx'), 'utf8');
const loader = readFileSync(join(process.cwd(), 'components/SiteLoader.tsx'), 'utf8');

describe('SplashCounter', () => {
  it('ships a veil that cannot receive a tap', () => {
    expect(markup).toContain('pointer-events-none fixed inset-0 z-[100]');
    // And it still says it is loading, for a screen reader.
    expect(markup).toContain('role="status"');
  });

  it('dismisses itself on the first real input', () => {
    expect(source).toContain("'pointerdown'");
    expect(source).toContain("'keydown'");
    expect(source).toMatch(/addEventListener\(type, finish/);
    expect(source).toMatch(/removeEventListener\(type, finish/);
  });
});

describe('SiteLoader', () => {
  it('does not raise the veil over a route that has already arrived', () => {
    expect(loader).toMatch(
      /setTimeout\(\(\) => \{\s*if \(document\.querySelector\('\[data-route-skeleton\]'\)\) setSlow\(true\);/,
    );
  });
});

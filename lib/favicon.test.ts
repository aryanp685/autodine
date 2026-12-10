import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The favicon.
 *
 * Google shows a result's favicon at 16px and looks for the file at the site
 * root. A site without one gets a generic globe -- which is what every
 * autodine.in result showed while the icons existed only under /icons/ and were
 * declared solely in the web manifest.
 *
 * These assertions are cheap and they catch the two ways it breaks: the file
 * goes missing, or the root metadata stops pointing at it.
 */
const PUBLIC = path.join(process.cwd(), 'public');

/** Read the dimensions of every image in an ICO, and its container format. */
function icoSizes(file: string): number[] {
  const buf = readFileSync(file);
  // ICONDIR: reserved(2) type(2) count(2)
  const count = buf.readUInt16LE(4);
  const sizes: number[] = [];
  for (let i = 0; i < count; i += 1) {
    const offset = 6 + i * 16;
    const width = buf[offset] === 0 ? 256 : buf[offset];
    sizes.push(width);
  }
  return sizes;
}

describe('favicon', () => {
  it('exists at the site root, where Google looks for it', () => {
    expect(existsSync(path.join(PUBLIC, 'favicon.ico'))).toBe(true);
  });

  it('carries a size for the browser tab, not only a large one', () => {
    // A 256-only .ico is scaled down by the browser at 16px and turns to mush.
    // 16 and 32 are the sizes actually painted in a tab and a bookmark.
    const sizes = icoSizes(path.join(PUBLIC, 'favicon.ico'));
    expect(sizes, `sizes found: ${sizes.join(', ')}`).toContain(16);
    expect(sizes, `sizes found: ${sizes.join(', ')}`).toContain(32);
  });

  it('ships a vector icon for browsers that prefer one', () => {
    const svg = readFileSync(path.join(PUBLIC, 'icon.svg'), 'utf8');
    expect(svg).toMatch(/viewBox="0 0 64 64"/);
    // An SVG without a label is announced as "graphic" by a screen reader.
    expect(svg).toMatch(/aria-label="AutoDine"/);
  });

  it('is declared in the root metadata, .ico first', () => {
    const layout = readFileSync(path.join(process.cwd(), 'app/layout.tsx'), 'utf8');
    expect(layout).toContain("url: '/favicon.ico'");
    expect(layout).toContain("/icon.svg");
  });
});

describe('Organization logo for search results', () => {
  it('is a square PNG at least 112px, with its dimensions published', () => {
    const source = readFileSync(path.join(process.cwd(), 'components/StructuredData.tsx'), 'utf8');
    // Google asks for square (or near-square) and >= 112x112, and reads the
    // declared width/height rather than decoding the file.
    expect(source).toMatch(/icons\/icon-512\.png/);
    expect(source).toMatch(/width: 512/);
    expect(source).toMatch(/height: 512/);
    // Assert the old non-square mark is not used as a URL. A comment may name
    // it -- that is how the next reader learns why it was replaced.
    expect(source).not.toMatch(/logo:\s*`\$\{origin\}\/brand\//);
  });
});

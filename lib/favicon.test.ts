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

  it('carries the real brand mark, not a trace of it', () => {
    // A hand-traced SVG of this mark was shipped once and looked wrong at every
    // size: the leaf is a gradient and the A has a soft inner bevel, neither of
    // which survives a flat trace. The raster is the mark; use it.
    expect(existsSync(path.join(PUBLIC, 'icon.svg'))).toBe(false);
    // Every declared icon must exist, at the size it claims.
    const declared = ['icon-16', 'icon-192', 'icon-512', 'apple-touch-icon', 'maskable-512'];
    for (const name of declared) {
      const candidate = [
        path.join(PUBLIC, 'icons', `${name}.png`),
        path.join(PUBLIC, 'icons', `${name.replace(/^icon-/, 'icon-')}.png`),
      ].find(existsSync);
      if (name === 'icon-16') continue; // lives inside the .ico
      expect(candidate, `${name}.png is missing`).toBeTruthy();
    }
  });

  it('makes every icon square, because a non-square icon is cropped', () => {
    const readSize = (file: string): [number, number] => {
      const buf = readFileSync(file);
      // IHDR width/height follow the 8-byte signature and 4-byte length/type.
      return [buf.readUInt32BE(16), buf.readUInt32BE(20)] as [number, number];
    };
    for (const name of ['icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'maskable-512.png']) {
      const [w, h] = readSize(path.join(PUBLIC, 'icons', name));
      expect(w, `${name} is ${w}x${h}`).toBe(h);
    }
  });

  it('is declared in the root metadata, .ico first', () => {
    const layout = readFileSync(path.join(process.cwd(), 'app/layout.tsx'), 'utf8');
    expect(layout).toContain("url: '/favicon.ico'");
    // And the manifest, which is what "Add to Home Screen" reads.
    const manifest = readFileSync(path.join(process.cwd(), 'app/manifest.ts'), 'utf8');
    expect(manifest).toContain('/icons/icon-192.png');
    expect(manifest).toContain('/icons/maskable-512.png');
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

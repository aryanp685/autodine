import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The browser tab is the only place the product name can appear twice without
 * anyone noticing. Every page publishes a fully branded title, so the root
 * layout must not append the brand again.
 */
const APP = path.resolve(import.meta.dirname);

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

/** The text from a page's metadata export to the end of the file. */
function metadataSource(file: string): string | null {
  const source = readFileSync(file, 'utf8');
  const start = source.search(/export (const metadata|async function generateMetadata)/);
  return start === -1 ? null : source.slice(start);
}

function firstTitle(source: string): string | null {
  const match = source.match(/title:\s*(?:'([^']*)'|`([^`]*)`)/);
  return match ? (match[1] ?? match[2]) : null;
}

const pageFiles = walk(APP).filter((file) => file.endsWith(`${path.sep}page.tsx`));

describe('page titles', () => {
  it('never appends the brand to a title that already carries it', () => {
    const layout = readFileSync(path.join(APP, 'layout.tsx'), 'utf8');
    // A plain branded string: Next needs `template` with `{ default }`, and that
    // template is what doubled the brand.
    expect(layout).toMatch(/title:\s*'[^']*AutoDine[^']*'/);
    expect(layout).not.toMatch(/\btemplate\s*:/);
  });

  it('brands every page title itself', () => {
    const titles = pageFiles
      .map((file) => ({ file, source: metadataSource(file) }))
      .filter((entry): entry is { file: string; source: string } => entry.source !== null)
      .map(({ file, source }) => ({ file, title: firstTitle(source) }))
      .filter((entry): entry is { file: string; title: string } => entry.title !== null);

    expect(titles.length).toBeGreaterThan(0);
    for (const { file, title } of titles) {
      expect(title, `${path.relative(APP, file)} publishes an unbranded tab title`).toContain('AutoDine');
    }
  });
});

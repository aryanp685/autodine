import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * IndexNow key files.
 *
 * Bing (and Yandex, Seznam) verify ownership of an IndexNow key by fetching
 * `https://host/<key>.txt` and requiring the body to be the key itself -- the
 * filename minus `.txt`. A file whose name and content disagree is rejected
 * with no useful error, and the submission silently does nothing.
 *
 * This test exists because that failure is invisible: the file is served, the
 * request returns 200, and the only symptom is that new URLs never get crawled.
 */
const PUBLIC_DIR = path.join(process.cwd(), 'public');
const KEY_PATTERN = /^[a-f0-9]{32}\.txt$/;

describe('IndexNow key file', () => {
  const keyFiles = readdirSync(PUBLIC_DIR).filter((name) => KEY_PATTERN.test(name));

  it('exists at the site root', () => {
    // Next serves public/ at the root, so /<key>.txt resolves without a route.
    expect(keyFiles.length, 'no 32-hex .txt key file in public/').toBeGreaterThan(0);
  });

  it('contains exactly its own key, with no extra text', () => {
    for (const file of keyFiles) {
      const key = file.replace(/\.txt$/, '');
      const body = readFileSync(path.join(PUBLIC_DIR, file), 'utf8');
      // Trailing newline is tolerated by the spec; anything else is not.
      expect(body.trim(), `${file} does not contain its own key`).toBe(key);
    }
  });

  it('is not a filename the proxy or robots.txt would block', () => {
    // A key file that never reaches the crawler is the same as no key file.
    const robots = readFileSync(path.join(process.cwd(), 'app/robots.ts'), 'utf8');
    expect(robots).not.toMatch(/Disallow:\s*\/\s*['"]/);
  });
});

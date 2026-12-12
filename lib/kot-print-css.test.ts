import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('KOT thermal print page sizing', () => {
  it('uses a named zero-margin page instead of inheriting the global A4 sheet', () => {
    const css = readFileSync('app/globals.css', 'utf8');

    expect(css).toMatch(/@page\s+kot-slip\s*\{\s*size:\s*auto;\s*margin:\s*0;\s*\}/);
    expect(css).toMatch(/\[data-kot-slip\]\s*\{\s*page:\s*kot-slip;\s*\}/);
  });
});

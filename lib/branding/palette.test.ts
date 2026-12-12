import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  ACCENTS,
  ACCENT_KEYS,
  DEFAULT_ACCENT,
  PAPER,
  GUEST_ACCENT,
  accentFrom,
  guestAccentStyle,
  contrast,
} from './palette';

/**
 * The palette is a security-shaped thing wearing a design hat: an owner's
 * colour choice is stored in a column with a CHECK constraint, rendered as an
 * inline CSS variable, and read by every guest screen. These tests pin the
 * three ways that can go wrong.
 */

describe('accent palette', () => {
  it('keeps every accent readable on paper and under white text', () => {
    for (const { key, accent } of ACCENTS) {
      // Used as text (a price, a link) on the paper background.
      expect(contrast(accent, PAPER), `${key} on paper`).toBeGreaterThanOrEqual(4.5);
      // Used as a button fill with white label text, which is how the add
      // control and the sticky dock actually render.
      expect(contrast(accent, '#ffffff'), `${key} under white`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('keeps soft washes light enough to sit behind dark text', () => {
    for (const { key, soft } of ACCENTS) {
      // A soft wash is a background; text on it is ink, not white.
      expect(contrast(soft, '#0c0b09'), `${key} soft under ink`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('keeps the product saffron action colour readable on paper and under white', () => {
    expect(contrast(GUEST_ACCENT.accent, PAPER), 'saffron on paper').toBeGreaterThanOrEqual(4.5);
    expect(contrast(GUEST_ACCENT.accent, '#ffffff'), 'white on saffron').toBeGreaterThanOrEqual(4.5);
    expect(contrast(GUEST_ACCENT.soft, '#0c0b09'), 'saffron wash under ink').toBeGreaterThanOrEqual(4.5);
  });

  it('keeps selected-navigation saffron text readable on paper and its soft wash', () => {
    const css = readFileSync(new URL('../../app/globals.css', import.meta.url), 'utf8');
    const ctaText = css.match(/--g-cta-text:\s*(#[0-9a-f]{6})/i)?.[1];
    expect(ctaText, 'the guest navigation text token should be a concrete color').toBeTruthy();
    expect(contrast(ctaText!, PAPER), 'saffron navigation text on paper').toBeGreaterThanOrEqual(4.5);
    expect(contrast(ctaText!, GUEST_ACCENT.soft), 'saffron text on the soft wash').toBeGreaterThanOrEqual(4.5);
  });

  it('has no duplicate keys or colours', () => {
    expect(new Set(ACCENT_KEYS).size).toBe(ACCENTS.length);
    expect(new Set(ACCENTS.map((a) => a.accent)).size).toBe(ACCENTS.length);
  });

  it('falls back to the default instead of throwing on junk', () => {
    // The guest menu must never fail to render because a row carries a value
    // this build does not know about.
    for (const junk of [null, undefined, '', 'neon', 42, {}, 'GREY']) {
      expect(accentFrom(junk).key).toBe(DEFAULT_ACCENT);
    }
    // Case and surrounding space are folded, so a stored row written by hand
    // still resolves to the colour it names -- and the default is no longer
    // the same key as the one this line checks, so a fallback cannot pass it.
    expect(accentFrom(' MAROON ').key).toBe('maroon');
    expect(accentFrom('terracotta').key).toBe('terracotta');
  });

  it('emits exactly the two variables the stylesheets consume', () => {
    expect(Object.keys(guestAccentStyle()).sort()).toEqual(['--p-accent', '--p-accent-soft']);
  });

  /**
   * Product actions have one saffron colour; this fallback helper takes no
   * restaurant input. A published identity theme is resolved separately by
   * guestBrandStyle and does not recolour the fixed action controls.
   */
  it('paints the product saffron accent and takes no restaurant input', () => {
    expect(guestAccentStyle).toHaveLength(0);
    expect(guestAccentStyle()['--p-accent']).toBe(GUEST_ACCENT.accent);
    expect(guestAccentStyle()['--p-accent-soft']).toBe(GUEST_ACCENT.soft);
    expect(guestAccentStyle()).toEqual({
      '--p-accent': '#c2410c',
      '--p-accent-soft': '#fff1e6',
    });
    expect(DEFAULT_ACCENT).toBe('maroon');
  });

  /**
   * The database has its own copy of this list inside a CHECK constraint, and
   * the two must agree. Drift in either direction is a real bug: a key the
   * database refuses means an owner presses Save and is told nothing was
   * saved; a key the app does not know means a stored branding silently
   * reverts to forest on every render.
   */
  it('matches the accent CHECK constraint in the migration', () => {
    const sql = readFileSync(
      new URL('../../supabase/migrations/20261025001000_restaurant_branding.sql', import.meta.url),
      'utf8',
    );
    const match = sql.match(/check\s*\(\s*accent\s+in\s*\(([^)]*)\)/i);
    expect(match, 'accent CHECK constraint not found in the migration').toBeTruthy();

    const inSql = match![1]
      .split(',')
      .map((part) => part.trim().replace(/^'|'$/g, ''))
      .filter(Boolean)
      .sort();

    expect(inSql).toEqual([...ACCENT_KEYS].sort());
  });
});

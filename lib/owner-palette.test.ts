import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * The owner surface's colour contract, read out of the stylesheet itself.
 *
 * Why a test on CSS text rather than a screenshot: there is no browser in CI,
 * and the failures this catches are not subjective ones. The palette has
 * already shipped two ways it can go wrong without anyone noticing --
 *
 *   1. a token that does not carry the contrast its own comment claims, and
 *   2. a colour left behind by an older palette in a rule nobody re-read (the
 *      ambient wash kept a blue corner for a whole accent change).
 *
 * Both are arithmetic on the source. The aesthetic judgement stays with the
 * person looking at the screen; what is checked here is that the numbers on the
 * screen are the numbers the system promises.
 */

const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');

/** The owner token block: `[data-app] [data-surface='owner']`. */
function ownerTokens(): Record<string, string> {
  const start = css.indexOf("[data-app] [data-surface='owner'] {");
  expect(start, 'the owner token block has moved or been renamed').toBeGreaterThan(-1);
  const end = css.indexOf('\n}', start);
  const block = css.slice(start, end);
  const tokens: Record<string, string> = {};
  for (const m of block.matchAll(/^\s*--([\w-]+)\s*:\s*([^;]+);/gm)) {
    tokens[m[1]] = m[2].trim();
  }
  return tokens;
}

const tokens = ownerTokens();

function rgb(value: string): [number, number, number] {
  const hex = value.match(/^#([0-9a-f]{6})$/i);
  if (hex) {
    const n = hex[1];
    return [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16)) as [number, number, number];
  }
  const rgba = value.match(/^rgba?\(([^)]+)\)$/);
  if (rgba) {
    const [r, g, b] = rgba[1].split(',').map((v) => Number(v.trim()));
    return [r, g, b];
  }
  throw new Error(`not a colour: ${value}`);
}

/** Flatten an alpha token onto an opaque background, the way the browser does. */
function over(alpha: string, base: string): [number, number, number] {
  const a = Number(alpha.match(/rgba\([^)]*,\s*([\d.]+)\s*\)/)?.[1] ?? 1);
  const [fr, fg, fb] = rgb(alpha);
  const [br, bg, bb] = rgb(base);
  return [fr * a + br * (1 - a), fg * a + bg * (1 - a), fb * a + bb * (1 - a)];
}

function luminance(colour: [number, number, number]): number {
  const [r, g, b] = colour
    .map((v) => v / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: [number, number, number], b: [number, number, number]): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe('owner palette tokens', () => {
  it('defines every token the surface paints with', () => {
    for (const name of [
      'p-paper',
      'p-card',
      'p-ink',
      'p-ink-46',
      'p-accent',
      'p-accent-strong',
      'p-accent-soft',
      'p-on-ink',
      'p-live',
      'p-due',
      'p-rail',
      'p-rail-ink',
    ]) {
      expect(tokens[name], `--${name} is missing`).toBeTruthy();
    }
  });

  it('can be read as text and as a fill with the same token', () => {
    // Anything on the surface may be set in the accent, and a filled action is
    // the accent behind its own label. Both have to clear 4.5:1.
    expect(contrast(rgb(tokens['p-accent']), rgb(tokens['p-card']))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(rgb(tokens['p-on-ink']), rgb(tokens['p-accent']))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(rgb(tokens['p-accent']), rgb(tokens['p-accent-soft']))).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps body type and meta type readable on the field and on a card', () => {
    for (const base of ['p-paper', 'p-card']) {
      const bg = rgb(tokens[base]);
      expect(contrast(over(tokens['p-ink'], tokens[base]), bg)).toBeGreaterThanOrEqual(7);
      // 0.62 alpha is the quiet end of the ramp; below 4.5 it reads as
      // switched off rather than as secondary.
      expect(contrast(over(tokens['p-ink-46'], tokens[base]), bg)).toBeGreaterThanOrEqual(4.5);
    }
    /* The rail is a sand column (2026-11-27) with the current row a filled
       orange pill, so it is read through its own espresso ink, not the page's:
       rail-ink clears 7:1 on the fill, and the quiet end of the rail ramp
       (0.66 alpha) clears 4.5:1. */
    const rail = rgb(tokens['p-rail']);
    expect(contrast(rgb(tokens['p-rail-ink']), rail)).toBeGreaterThanOrEqual(7);
    expect(contrast(over(tokens['p-rail-ink-40'], tokens['p-rail']), rail)).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps the quiet meta ramp legible at the 10.5px size it is painted at', () => {
    /* The owner's 2026-12-01 screenshot: the active-table card's session line
       and "Paid / Outstanding" line were so faint they could not be read, even
       though the token measured ~5.9:1. Thin strokes at 10.5px lose coverage to
       antialiasing, so the meta ramp has to clear 7:1 -- the floor for body
       text, not the 4.5:1 floor written for large type. */
    for (const base of ['p-paper', 'p-card']) {
      const bg = rgb(tokens[base]);
      expect(contrast(over(tokens['p-ink-46'], tokens[base]), bg)).toBeGreaterThanOrEqual(7);
    }
  });

  it('keeps both status meanings readable on their own washes', () => {
    expect(contrast(rgb(tokens['p-live']), rgb(tokens['p-live-soft']))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(rgb(tokens['p-due']), rgb(tokens['p-due-soft']))).toBeGreaterThanOrEqual(4.5);
    expect(tokens['p-live']).not.toBe(tokens['p-due']);
  });
});

describe('no colour survives from a palette that has been replaced', () => {
  it('has no trace of the retired blue accent', () => {
    expect(css).not.toMatch(/rgba\(\s*0,\s*102,\s*204/);
    expect(css).not.toMatch(/#0066cc/i);
    expect(css).not.toMatch(/#0058b9/i);
  });

  it('derives the ambient wash from the accent token, not from a remembered hex', () => {
    const start = css.indexOf('/* The wash: barely there, on purpose.');
    expect(start).toBeGreaterThan(-1);
    const block = css.slice(start, css.indexOf('\n}', start));
    expect(block).toContain('var(--p-accent)');
  });
});

/**
 * Phase 3: the chrome is MAPPED onto the room, not painted beside it.
 *
 * The owner asked for the sand rail with the orange pill, so the rail itself
 * stays. What this pins is that the chrome has no colour of its own: the rail
 * column, the filled current row and the top bar all read from the same tokens
 * the cards do, and the owner field and the auth field stay the same cream.
 * Move the accent and the row moves with it; drift the field and this fails.
 */
describe('owner chrome is mapped onto the same room as auth', () => {
  function authTokens(): Record<string, string> {
    const start = css.indexOf("[data-surface='owner'][data-auth-shell] {");
    expect(start, 'the auth shell token block has moved or been renamed').toBeGreaterThan(-1);
    const block = css.slice(start, css.indexOf('\n}', start));
    const out: Record<string, string> = {};
    for (const m of block.matchAll(/^\s*--([\w-]+)\s*:\s*([^;]+);/gm)) out[m[1]] = m[2].trim();
    return out;
  }

  it('paints the current row in the one action colour, with a readable label', () => {
    expect(tokens['p-rail-active']).toBe(tokens['p-accent']);
    expect(
      contrast(rgb(tokens['p-rail-active-ink']), rgb(tokens['p-rail-active'])),
      'the label on the filled current row',
    ).toBeGreaterThanOrEqual(4.5);
    for (const name of ['p-rail-raised', 'p-rail-line', 'p-rail-hover', 'p-rail-active-ink']) {
      expect(tokens[name], `--${name} is missing`).toBeTruthy();
    }
  });

  it('keeps the owner field and the auth field on one cream', () => {
    const auth = authTokens();
    const owner = rgb(tokens['p-paper']);
    const authPaper = rgb(auth['p-paper'] as string);
    for (let i = 0; i < 3; i += 1) {
      expect(
        Math.abs(owner[i] - authPaper[i]),
        'the owner room and the auth room have drifted onto different fields',
      ).toBeLessThanOrEqual(8);
    }
  });
});

/**
 * The selected counter ticket is the one row on the screen drawn on a warm
 * wash rather than white. Its words must still be readable -- every word in
 * it, including the near-black ticket code, came back unreadable once because
 * the wash was a `color-mix()` and a contrast reading cannot resolve a blended
 * background. The rule is a token like every other surface.
 */
describe('the selected counter ticket sits on a token, not a blend', () => {
  it('fills the pressed row with the palette value', () => {
    const at = css.indexOf(".o-choice[aria-pressed='true'] {");
    expect(at, 'the pressed ticket rule has moved or been renamed').toBeGreaterThan(-1);
    const block = css.slice(at, css.indexOf('}', at));
    const background = /background:\s*([^;]+);/.exec(block)?.[1]?.trim();
    expect(background, 'the pressed ticket lost its background').toBeTruthy();
    expect(background).toBe('var(--p-accent-soft)');
    expect(background).not.toContain('color-mix');
  });
});

/**
 * The `hidden` attribute, which preflight would normally cover.
 *
 * This stylesheet imports Tailwind without its preflight, so a panel that closes
 * by setting `hidden` on a `flex` element stayed on screen: the utility painted
 * it, the attribute did nothing, and the kitchen's "Adjust voice" button looked
 * dead. The rule has to be !important for the same reason preflight's is --
 * otherwise the utility layer wins again.
 */
describe('the hidden attribute is honoured', () => {
  it('stops a display utility from painting a hidden element', () => {
    const rule = /\[hidden\][\s\S]{0,120}?\{[^}]*display:\s*none\s*!important/;
    expect(css.match(rule), 'nothing in the stylesheet hides a `hidden` attribute').toBeTruthy();
  });
});

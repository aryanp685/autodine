import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * The staff surface's two quiet accessibility promises, read out of the
 * stylesheet.
 *
 * Both have already broken once in this product:
 *
 *   1. the muted ink that carries 11.5px table captions was 3.8:1 on white and
 *      on paper, which axe flags on the order ledger; and
 *   2. the "Go to a screen" pill said it drew a focus state, but its
 *      `focus-within:` utilities never resolved -- the arbitrary ring colour it
 *      carried was read as a width, so the ring stayed transparent and a
 *      keyboard user got no focus indicator at all.
 *
 * Neither is visible in a unit test of the component, and neither is
 * subjective: both are arithmetic on the source.
 */

const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
const opsSurface = readFileSync(new URL('../components/owner/OpsSurface.tsx', import.meta.url), 'utf8');

function rgb(value: string): [number, number, number] {
  const hex = value.match(/^#([0-9a-f]{6})$/i);
  if (hex) {
    const n = hex[1];
    return [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16)) as [number, number, number];
  }
  const rgba = value.match(/^rgba?\(([^)]+)\)$/);
  if (rgba) {
    return rgba[1].split(',').slice(0, 3).map((v) => Number(v.trim())) as [number, number, number];
  }
  throw new Error(`not a colour: ${value}`);
}

function over(alpha: string, base: string): [number, number, number] {
  const a = Number(alpha.match(/rgba\([^)]*,\s*([\d.]+)\s*\)/)?.[1] ?? 1);
  const [fr, fg, fb] = rgb(alpha);
  const [br, bg, bb] = rgb(base);
  return [fr * a + br * (1 - a), fg * a + bg * (1 - a), fb * a + bb * (1 - a)];
}

function luminance(colour: [number, number, number]): number {
  const [r, g, b] = colour.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(fg: [number, number, number], bg: [number, number, number]): number {
  const [hi, lo] = [luminance(fg), luminance(bg)].sort((a, b) => b - a);
  return (hi + 0.05) / (lo + 0.05);
}

/** Every muted-ink declaration in the stylesheet, with the block it sits in. */
function mutedInkDeclarations(): string[] {
  return [...css.matchAll(/--p-ink-46:\s*([^;]+);/g)].map((m) => m[1].replace('!important', '').trim());
}

describe('staff surface contrast', () => {
  it('keeps the muted ink above 4.5:1 on both white cards and paper', () => {
    // The same token is set twice: inline by OpsSurface (which wraps the menu
    // board and every ops screen) and in the staff stylesheet. A test that read
    // only one of them would pass while the other screen stayed at 3.8:1.
    const declarations = [
      ...mutedInkDeclarations(),
      ...((opsSurface.match(/'--p-ink-46':\s*'([^']+)'/g) ?? []).map((line) => line.split("'")[3])),
    ].filter((value) => /rgba\(23,\s*43,\s*35/.test(value));
    expect(declarations.length, 'the staff muted-ink declarations have moved').toBeGreaterThan(0);

    for (const value of declarations) {
      for (const background of ['#ffffff', '#fbf7f0', '#f3ece0']) {
        const ratio = contrast(over(value, background), rgb(background));
        expect(ratio, `--p-ink-46: ${value} on ${background}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});

describe('the filled action', () => {
  /*
   * `btn('solid')` and the selected chip are white ink on `--p-accent`, at
   * 12.5-13px. The old #e87516 measured 3.0:1, so every filled action in the
   * product failed AA; the stylesheet, the ops kit and the welcome override all
   * set the token, and any one of them left behind paints a button the user
   * cannot read.
   */
  function blockDeclarations(marker: string, property: string): string[] {
    const at = css.indexOf(marker);
    expect(at, `${marker} has moved out of the stylesheet`).toBeGreaterThanOrEqual(0);
    const block = css.slice(at, css.indexOf('}', at));
    const matches = [...block.matchAll(new RegExp(`${property}:\\s*([^;]+);`, 'g'))].map((m) =>
      m[1].replace('!important', '').trim(),
    );
    expect(matches.length, `${property} is not declared in ${marker}`).toBeGreaterThan(0);
    return matches;
  }

  it('is white on the accent at 4.5:1 or better, in every palette that sets it', () => {
    const accents = [
      ...blockDeclarations(':not([data-onboarding-shell]) {', '--p-accent'),
      ...blockDeclarations("[data-ops='swagat-welcome'] {", '--p-accent'),
      ...(opsSurface.match(/'--p-accent':\s*'(#[0-9a-f]{6})'/g) ?? []).map(
        (line) => line.split("'")[3],
      ),
    ];
    const hovers = [
      ...blockDeclarations(':not([data-onboarding-shell]) {', '--p-accent-strong'),
      ...blockDeclarations("[data-ops='swagat-welcome'] {", '--p-accent-strong'),
      ...(opsSurface.match(/'--p-accent-strong':\s*'(#[0-9a-f]{6})'/g) ?? []).map(
        (line) => line.split("'")[3],
      ),
    ];

    expect(accents.length, 'the accent declarations have moved').toBeGreaterThan(0);
    expect(hovers.length, 'the hover declarations have moved').toBeGreaterThan(0);
    expect(new Set(accents).size, `the staff screens disagree: ${accents.join(', ')}`).toBe(1);

    for (const value of [...accents, ...hovers]) {
      expect(contrast(rgb(value), rgb('#ffffff')), `${value} behind a white label`).toBeGreaterThanOrEqual(
        4.5,
      );
    }
  });
});

describe('the search pill focus state', () => {
  it('is drawn in CSS with an accent ring, not left to utilities that can fail silently', () => {
    const rule = css.match(/\.shell-search:focus-within\s*\{([^}]*)\}/)?.[1];
    expect(rule, '.shell-search:focus-within is gone; the pill has no visible focus').toBeDefined();
    expect(rule).toContain('background: var(--p-card)');
    expect(rule).toContain('2px var(--p-accent-deep)');
  });
});

describe('the dashboard hero call to action', () => {
  /** The hex a `--dash-*` token is declared with. */
  function token(name: string): string {
    const value = css.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6});`, 'i'))?.[1];
    if (!value) throw new Error(`--${name} is no longer declared in the stylesheet`);
    return value;
  }

  function declarations(selector: string): string {
    const rule = css.match(new RegExp(`${selector}\\s*\\{([^}]*)\\}`))?.[1];
    if (!rule) throw new Error(`${selector} is gone from the stylesheet`);
    return rule;
  }

  it('keeps its label above 4.5:1 against the orange in both states', () => {
    const label = declarations('\\.dash-hero-cta').match(/color:\s*var\(--([a-z-]+)\)/)?.[1];
    expect(label, 'the hero CTA label no longer names an ink token').toBeDefined();

    const ground = declarations('\\.dash-hero-cta').match(/background:\s*var\(--([a-z-]+)\)/)?.[1];
    const hoverGround = declarations('\\.dash-hero-cta:hover').match(
      /background:\s*var\(--([a-z-]+)\)/,
    )?.[1];
    expect(ground, 'the hero CTA lost its background token').toBeDefined();
    expect(hoverGround, 'the hero CTA lost its hover background token').toBeDefined();

    for (const state of [ground as string, hoverGround as string]) {
      const ratio = contrast(rgb(token(label as string)), rgb(token(state)));
      expect(ratio, `${label} on ${state}`).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('the dashboard QR annotation', () => {
  /** The hex a `--dash-*` token is declared with. */
  function token(name: string): string {
    const value = css.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6});`, 'i'))?.[1];
    if (!value) throw new Error(`--${name} is no longer declared in the stylesheet`);
    return value;
  }

  it('keeps its label readable on the surface it draws, not just in the shadow', () => {
    const rule = css.match(/\.dash-qr-callout-text\s*\{([^}]*)\}/)?.[1];
    if (!rule) throw new Error('.dash-qr-callout-text is gone from the stylesheet');

    const ink = rule.match(/color:\s*var\(--([a-z-]+)\)/)?.[1];
    const ground = rule.match(/background-color:\s*var\(--([a-z-]+)\)/)?.[1];
    expect(ink, 'the annotation no longer names an ink token').toBeDefined();
    expect(ground, 'the annotation no longer draws its own ground').toBeDefined();

    const ratio = contrast(rgb(token(ink as string)), rgb(token(ground as string)));
    expect(ratio, `${ink} on ${ground}`).toBeGreaterThanOrEqual(4.5);
  });
});

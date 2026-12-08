import type { CSSProperties, ReactNode } from 'react';

/**
 * The "Counter Clarity" ops surface, applied as token overrides.
 *
 * WHY OVERRIDES AND NOT NEW MARKUP
 *
 * The staff kit expresses no colour, radius or shadow of its own: every
 * component reads a `--p-*` token from `[data-surface='owner']`, which is what
 * lets a whole surface be retuned from one block. Menu and Tables are the two
 * screens restaurant staff keep open all day during service, so they carry the
 * ops direction: a cooler porcelain field, graphite ink, one copper accent for
 * "this is where you are / this control is on", and a tighter 8px control
 * radius. Every component inside keeps its contract untouched -- only the
 * values move.
 *
 * SCOPE
 *
 * The wrapper repaints the full page field by cancelling the shell's `main`
 * padding (px-5 pt-7 pb-24 / sm:px-8 sm:pt-10), so there is no two-tone seam
 * against the neighbouring screens' paper. The rail and DashboardBar are
 * outside this wrapper by design: they are shared chrome, not part of these
 * two screens.
 *
 * Contrast: copper `#C2410C` on white is 4.6:1 and on the soft wash 4.5:1, so
 * it passes AA for the large/bold and UI uses it is given (accent fills carry
 * white at 4.6:1, accent labels sit on `--p-accent-soft`). Graphite
 * `#1C2321` on the field is over 14:1.
 */
export const OPS_SURFACE_STYLE: CSSProperties = {
  /* Unified Orange Dashboard palette: warm cream field, pure white cards. */
  '--p-paper': '#fbf7f0',
  '--p-paper-deep': '#f3ece0',
  '--p-paper-veil': 'rgba(23, 43, 35, 0.024)',
  '--p-glass': 'rgba(252, 248, 242, 0.92)',
  '--p-surface': '#ffffff',
  '--p-card': '#ffffff',

  /* Ink: deep pine-charcoal matching the approved Orange Dashboard. */
  '--p-ink': '#172b23',
  '--p-ink-80': 'rgba(23, 43, 35, 0.86)',
  '--p-ink-64': 'rgba(23, 43, 35, 0.72)',
  /* 0.68, not 0.58: this ink carries 11.5px table captions on white and on
     paper, where 0.58 measured 3.8:1. 0.68 measures 5.2:1 on either. */
  '--p-ink-46': 'rgba(23, 43, 35, 0.68)',
  '--p-ink-28': 'rgba(23, 43, 35, 0.36)',
  '--p-ink-12': 'rgba(23, 43, 35, 0.14)',
  '--p-ink-07': 'rgba(23, 43, 35, 0.065)',

  /* Primary brand accent: vibrant AutoDine orange (#E87516). */
  /* The same burnt orange as the stylesheet's staff block and the welcome
     palette: white on #e87516 measured 3.0:1, and every filled button in this
     kit is white on the accent. 4.8:1 here, 6.4:1 on the hover step. */
  '--p-accent': '#c2410c',
  '--p-accent-strong': '#a3370a',
  '--p-accent-deep': '#c2410c',
  '--p-accent-soft': '#fff1e6',
  '--p-accent-wash': 'rgba(232, 117, 22, 0.055)',
  '--p-accent-line': 'rgba(232, 117, 22, 0.34)',
  '--p-on-ink': '#ffffff',

  /* Semantic status tones matching the approved Dashboard pills. */
  '--p-live': '#1c5c3d',
  '--p-live-soft': '#e7f4ec',
  '--p-due': '#b4340e',
  '--p-due-soft': '#fdece6',

  /* Warm hairline borders matching .dash-card. */
  '--p-line': '#ece2d4',
  '--p-line-soft': '#f1e8dc',
  '--p-line-strong': '#dfd1be',

  /* Geometry: soft 20px white cards, matching the approved Dashboard. */
  '--p-r-card': '20px',
  '--p-r-block': '14px',
  '--p-r-control': '12px',
  '--p-r-chip': '10px',
} as CSSProperties;

/**
 * The public-facing welcome, carried inside the product.
 *
 * The landing page and the auth screens already speak one language: cream
 * paper, Fraunces for display type. The Overview is the first screen after
 * sign-in, so it should not feel like a different product. 2026-11-27: the
 * accent moved from forest to the brand's burnt orange, to match the owner's
 * reference dashboard -- sand rail, orange current row, white cards, orange
 * marks. `--p-live` keeps its own green because "settled" is a state, not a
 * brand colour.
 */
export const WELCOME_SURFACE_STYLE: CSSProperties = {
  /* Surfaces: the reference's near-white cream field, white cards above it. */
  '--p-paper': '#fffaf4',
  '--p-paper-deep': '#f3ebdd',
  '--p-paper-veil': 'rgba(43, 32, 21, 0.022)',
  '--p-glass': 'rgba(255, 255, 255, 0.9)',
  '--p-surface': '#ffffff',
  '--p-card': '#ffffff',

  /* Ink: the landing's heading colour, warmed through the ramp. */
  '--p-ink': '#2b2015',
  '--p-ink-80': 'rgba(43, 32, 21, 0.86)',
  '--p-ink-64': 'rgba(43, 32, 21, 0.72)',
  '--p-ink-46': 'rgba(43, 32, 21, 0.62)',
  '--p-ink-28': 'rgba(43, 32, 21, 0.38)',
  '--p-ink-12': 'rgba(43, 32, 21, 0.14)',
  '--p-ink-07': 'rgba(43, 32, 21, 0.07)',

  /* Accent: burnt orange, the reference's action colour. 5.2:1 behind white. */
  '--p-accent': '#c2410c',
  '--p-accent-strong': '#a3370a',
  '--p-accent-soft': '#fcefe8',
  '--p-accent-wash': 'rgba(194, 65, 12, 0.045)',

  /* The one warm mark on the page (the revenue curve), never a fill behind
     body copy. */
  '--p-ember': '#c2410c',

  /* Rail and lines follow the new ink so the chrome stays one room. */
  '--p-rail': '#fffdf9',
  '--p-rail-raised': '#ffffff',
  '--p-rail-ink': '#2b2015',
  '--p-rail-ink-64': 'rgba(43, 32, 21, 0.72)',
  '--p-rail-ink-40': 'rgba(43, 32, 21, 0.64)',
  '--p-rail-line': 'rgba(43, 32, 21, 0.09)',
  '--p-rail-active': 'rgba(31, 77, 58, 0.1)',
  '--p-line': 'rgba(43, 32, 21, 0.1)',
  '--p-line-soft': 'rgba(43, 32, 21, 0.06)',
  '--p-line-strong': 'rgba(43, 32, 21, 0.18)',

  /* Geometry: the landing's softer cards, a 12px block inside them. */
  '--p-r-card': '18px',
  '--p-r-block': '12px',
  '--p-r-control': '12px',
  '--p-r-chip': '8px',
} as CSSProperties;

/**
 * Cancels the shell `main` padding while restoring it inside, so the ops field
 * reaches the edges of the content area exactly where the default paper does.
 */
const FIELD_CLASS =
  '-mx-5 -mt-7 -mb-24 px-5 pt-7 pb-24 sm:-mx-8 sm:-mt-10 sm:px-8 sm:pt-10 lg:-mt-10 bg-paper text-gink antialiased';

export function OpsSurface({
  children,
  tone = 'ops',
}: {
  children: ReactNode;
  /** `welcome` carries the landing/auth palette; `ops` is the counter kit. */
  tone?: 'ops' | 'welcome';
}) {
  return (
    <div
      data-ops={tone === 'welcome' ? 'swagat-welcome' : 'counter-clarity'}
      style={tone === 'welcome' ? WELCOME_SURFACE_STYLE : OPS_SURFACE_STYLE}
      className={FIELD_CLASS}
    >
      {children}
    </div>
  );
}

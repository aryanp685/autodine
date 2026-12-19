/**
 * The staff kit's class strings, with no components attached.
 *
 * `chrome.tsx` draws the staff shell, and the shell reaches DashboardBar and
 * through it the rail's GSAP import. Auth and onboarding need the button and
 * field shapes but must not drag the shell into their client bundle, so the
 * strings live here and `chrome.tsx` re-exports them for the staff screens.
 */

export type BtnTone = 'solid' | 'primary' | 'ghost' | 'quiet' | 'danger' | 'forest' | 'accent';
export type BtnSize = 'sm' | 'md';

/**
 * The class string for a button or a link that looks like one.
 *
 * A string rather than a component because these appear as `<button>`,
 * `<a>`, next/link and `<input type=submit>` across fifteen screens, and a
 * wrapper that renders one of those four would need a prop for each. What
 * matters is that they are identical, which the string guarantees.
 */
export function btn(tone: BtnTone = 'solid', size: BtnSize = 'md'): string {
  /*
   * PILLS, LIKE APPLE'S OWN BUTTONS.
   *
   * An earlier pass made actions rectangles on the argument that a pill should
   * mean "status, not control". That was a rule about a design nobody wanted:
   * on a white surface a rectangular action with a grey border is the shape of
   * a form control from 2010, and a screen with four of them reads as a form,
   * not as a product. Apple's web buttons are pills -- "Buy", "Learn more",
   * "Get started" -- and the pill reads as a thing you press.
   *
   * So the geometry is 999px, the height is 36 (sm) or 44 (md), and the
   * difference between the tones is FILL and WEIGHT, not outline:
   *
   *   solid    accent fill, white label -- the default action
   *   primary  the same fill, for the one action a screen exists for
   *   ghost    a pale grey fill, no border -- a secondary action
   *   quiet    no fill at all, accent label -- a text button
   *   danger   no fill, alert label, a red wash on hover
   *
   * NONE of them draws a border. That is the point: the platform's own 1px
   * button border used to survive under every class string in the product (see
   * the button reset in app/globals.css), and the fix is to have nothing to
   * override -- a fill or a colour, never an outline.
   *
   * The press is still 1px of travel and the shadow still lifts, because a
   * control that does nothing when a finger lands on it reads as disabled.
   */
  const base =
    'relative inline-flex items-center justify-center gap-2 rounded-full font-medium whitespace-nowrap transition-[background-color,border-color,color,box-shadow,transform] duration-150 ease-[var(--o-ease)] before:absolute before:-inset-1 before:rounded-full before:content-[\'\'] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--p-accent)] disabled:cursor-not-allowed disabled:opacity-45 disabled:active:translate-y-0 disabled:active:scale-100 active:translate-y-px active:scale-[0.98]';
  const box = size === 'sm' ? 'h-9 px-4 text-[12.5px]' : 'h-11 px-5 text-[13px]';
  const tones: Record<BtnTone, string> = {
    /* ONE FILLED COLOUR IN THE PRODUCT.
       There used to be a second filled tone -- the ink -- and it was the thing
       that made a page look assembled from two systems: "Enable" on a table
       card was a black pill sitting in a row of blue text actions, so the row
       had two hierarchies and neither was obvious. A filled action is the
       accent, full stop; the ink is for type and for the rail's scrim. */
    solid:
      'bg-[var(--p-accent)] text-[var(--p-on-ink)] hover:bg-[var(--p-accent-strong)] active:bg-[var(--p-accent-strong)]',
    primary:
      'bg-[var(--p-accent)] text-[var(--p-on-ink)] hover:bg-[var(--p-accent-strong)] active:bg-[var(--p-accent-strong)]',
    /* The public-site action: deep forest with a white label. Only the
       marketing page uses it -- its palette is cream and forest, outside the
       product's token layer -- so a product screen and a landing page never
       share a fill. */
    forest:
      'bg-forest text-white hover:bg-forest-strong active:bg-forest-strong',
    /* The same burnt-orange fill under its own name, for callers that name the
       colour instead of the rank. It is identical to `solid` on purpose: one
       filled action colour in the product. */
    accent:
      'bg-[var(--p-accent)] text-[var(--p-on-ink)] hover:bg-[var(--p-accent-strong)] active:bg-[var(--p-accent-strong)]',
    ghost:
      'bg-[color-mix(in_oklab,var(--p-ink)_7%,transparent)] text-gink hover:bg-[color-mix(in_oklab,var(--p-ink)_11%,transparent)]',
    quiet:
      'text-[var(--p-accent-deep)] hover:bg-[color-mix(in_oklab,var(--p-accent)_10%,transparent)]',
    danger:
      'text-[var(--p-due)] hover:bg-[color-mix(in_oklab,var(--p-due)_10%,transparent)]',
  };
  return `staff-button staff-button--${tone} ${base} ${box} ${tones[tone]}`;
}

/**
 * The class string for a filter chip that is also a link.
 *
 * Segmenteds are buttons because they change what is on the page. A time range
 * and an order filter are not: they are places, with a URL somebody can send to
 * a colleague, so they have to stay <Link> and cannot use the component. They
 * should still look and behave identically -- same height, same radius, same
 * pressed state -- and the keyboard must be able to see where it is, which the
 * hand-written copy on the orders screen did not do.
 */
export function chipClass(active: boolean): string {
  /*
   * A filter chip is a pill too, and it carries NO border in either state.
   *
   * The old chip was a bordered rectangle that switched its border colour when
   * picked, which meant the resting state was already an outlined box -- three
   * of them in a row looked like a form. A pill with a fill reads as a filter,
   * and the selected one is the accent itself: "these rows" is a state, and
   * the accent is what this surface uses for a state. Never a green fill: on
   * the operations screens green means "paid", and a green filter chip beside
   * a green payment pill would read as a statement about the rows.
   *
   * Both states keep the same height and the same horizontal padding, so
   * picking one does not resize the row it sits in.
   */
  return [
    // `staff-chip` is a stable hook for stylesheets: the owner page head
    // repaints every bare link in it as a white card, and without a marker a
    // chip up there lost its fill -- the selected range chip came out white on
    // white.
    active ? 'staff-chip-on' : 'staff-chip-off',
    'staff-chip inline-flex h-9 items-center rounded-full px-4 text-[12.5px] font-medium whitespace-nowrap',
    'transition-[background-color,color,box-shadow] duration-150 ease-[var(--o-ease)]',
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--p-accent)]',
    active
      ? // `--p-accent-deep` is the accent's own AA step, and it is the token
        // the chips use as "the accent": white on it is 5.2:1, while the old
        // #e87516 fill measured 3.0:1 at this 12.5px.
        'bg-[var(--p-accent-deep)] text-[var(--p-on-ink)] shadow-[0_6px_16px_-8px_color-mix(in_oklab,var(--p-accent)_70%,transparent)]'
      : 'bg-[color-mix(in_oklab,var(--p-ink)_6%,transparent)] text-gink-64 hover:bg-[color-mix(in_oklab,var(--p-ink)_9%,transparent)] hover:text-gink',
  ].join(' ');
}

/*
 * A field is a white sheet on paper, with a warm hairline and a copper focus
 * ring. It was a 60%-white box that turned greyer as the page behind it got
 * lighter -- on paper, translucent inputs look like holes.
 *
 * OVERRIDING THESE STRINGS: USE THE `!` SUFFIX
 *
 * `inputClass` already carries a height, a width and a font size. Appending a
 * SMALLER value does NOT override them, because Tailwind decides by stylesheet
 * order and sorts by value -- `.h-8` is emitted before `.h-11`, `.w-[142px]`
 * before `.w-full`, `.text-[12.5px]` before `.text-[13.5px]`. Measured in the
 * built CSS on 2026-10-24, after three call sites had silently shipped
 * full-width, 44px-tall "compact" fields.
 *
 * The deterministic override is Tailwind v4's important suffix:
 *
 *   className={`${inputClass} w-[142px]! h-9! text-[12.5px]!`}
 *
 * A test in components/live-controls.test.tsx fails on the unmarked form.
 */
const control =
  'staff-control w-full rounded-[var(--p-r-control)] border border-hair-strong bg-card px-3.5 text-[13.5px] text-gink transition-[border-color,box-shadow] duration-150 ease-[var(--o-ease)] placeholder:text-gink-28 hover:border-gink-28 focus:border-[var(--p-accent)] focus:ring-[3px] focus:ring-[color-mix(in_oklab,var(--p-accent)_20%,transparent)] focus:outline-none disabled:cursor-not-allowed disabled:bg-gink-07 disabled:text-gink-46';

export const inputClass = `${control} h-11`;
export const textareaClass = `${control} resize-y py-3 leading-[1.55]`;
export const selectClass = `${control} h-11 pr-8`;

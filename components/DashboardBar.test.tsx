// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { DashboardBar } from './DashboardBar';
import { DASHBOARD_LINKS, SHELL_GROUPS } from './shell-links';

// The sign-out control is a server action, and the action module imports
// `server-only`, which vitest cannot resolve. The action is not what these
// tests are about -- only that the control is there.
vi.mock('@/app/auth/actions', () => ({ signOutAction: async () => undefined }));

/**
 * The shell is on every staff screen, so a mistake here is a mistake on every
 * staff screen.
 *
 * The two failures worth guarding against are the ones that came from the old
 * horizontal strip: a destination that exists in the data but never renders
 * (the row scrolled sideways and the ninth link sat off screen), and a
 * `loading.tsx` that renders the shell without knowing which screen is
 * arriving, which used to light up the wrong tab for the length of a fetch.
 */

const OUTLET = {
  outlets: [
    { id: 'r1', name: 'Copper Pot', role: 'owner' },
    { id: 'r2', name: 'Copper Pot Baner', role: 'manager' },
  ],
  activeId: 'r1',
};

function html(props: Parameters<typeof DashboardBar>[0] = {}) {
  return renderToStaticMarkup(<DashboardBar {...props} />);
}

describe('DashboardBar', () => {
  it('renders every destination once in the rail and repeats only the current link and service shortcuts', () => {
    const out = html({ active: 'overview' });

    for (const link of DASHBOARD_LINKS) {
      const count = out.split(`href="${link.href}"`).length - 1;
      const expected = ['overview', 'orders', 'kitchen', 'cashier'].includes(link.key) ? 2 : 1;
      expect(count, `${link.label} (${link.href}) should appear`).toBe(expected);
    }
  });

  it('uses the same outlet role and operating mode for mobile shortcuts as the rail', () => {
    const shortcuts = (role: string, operatingMode: 'mode_a' | 'mode_b') => {
      const root = document.createElement('div');
      root.innerHTML = html({ active: 'overview', outlet: {
        outlets: [{ id: 'r1', name: 'Cafe', role }], activeId: 'r1', operatingMode,
      } });
      return [...root.querySelectorAll('nav[aria-label="Service shortcuts"] a')].map(link => link.getAttribute('href'));
    };
    expect(shortcuts('owner', 'mode_b')).toEqual(['/dashboard/orders', '/kitchen', '/cashier']);
    expect(shortcuts('manager', 'mode_a')).toEqual(['/dashboard/orders', '/kitchen']);
    expect(shortcuts('kitchen', 'mode_b')).toEqual(['/kitchen']);
    expect(shortcuts('cashier', 'mode_b')).toEqual(['/dashboard/orders', '/cashier']);
    expect(html({ active: 'orders' })).not.toContain('Service shortcuts');
  });

  it('marks the current screen for assistive technology, not only with colour', () => {
    const out = html({ active: 'reports' });

    expect(out).toContain('aria-current="page"');
    // Twice, never more or on the wrong screen: once on the rail's Reports
    // link, once on the top bar's self-link for the same page.
    expect(out.split('aria-current="page"').length - 1).toBe(2);
    // And they are the right ones: every aria-current sits on the Reports link.
    for (const match of out.matchAll(/aria-current="page"/g)) {
      const at = match.index ?? 0;
      const open = out.lastIndexOf('<a', at);
      const around = out.slice(open, out.indexOf('>', at) + 1);
      expect(around).toContain('href="/dashboard/reports"');
    }
  });

  /**
   * A skeleton renders before the router knows which screen it is paying for.
   * Claiming "Overview" would be a lie told at exactly the moment the user is
   * waiting to find out where they are.
   */
  it('claims no current page when it is not told which one', () => {
    const out = html();
    expect(out).not.toContain('aria-current="page"');
  });

  it('names the venue and the caller\'s role at the foot of the rail', () => {
    const out = html({ active: 'overview', outlet: OUTLET });

    expect(out).toContain('Copper Pot');
    expect(out).toContain('owner');
    expect(out).toContain('CP');
  });

  /**
   * With one outlet there is nothing to switch between, so the picker is not
   * rendered -- the venue name is already at the foot of the rail, and printing
   * it twice in a 244px column reads as a bug.
   */
  it('hides the outlet picker when there is only one outlet', () => {
    const single = { outlets: [OUTLET.outlets[0]], activeId: 'r1' };
    expect(html({ active: 'overview', outlet: single })).not.toContain('id="outlet-switcher"');
    expect(html({ active: 'overview', outlet: OUTLET })).toContain('id="outlet-switcher"');
  });

  it('offers a way out only where somebody is signed in', () => {
    expect(html({ active: 'overview' })).toContain('Sign out');
    expect(html({ active: 'overview', signOut: false })).not.toContain('Sign out');
  });

  /**
   * The drawer on a phone needs a way to be opened and a way to be dismissed.
   * Both are real buttons with names: an icon-only control with no accessible
   * label is unusable with a screen reader. The closer's name is a visually
   * hidden span rather than an `aria-label`, so the label is also real text on
   * the page -- text extraction and print can see it, and so can anything that
   * looks a control up by its words.
   */
  it('gives the drawer an opener and a closer, both labelled', () => {
    const out = html({ active: 'overview' });

    expect(out).toContain('aria-controls="app-rail"');
    expect(out).toContain('id="app-rail"');
    expect(out).toContain('<span class="sr-only">Close navigation</span>');
    expect(out).toContain('type="submit"');
  });

  it('groups the destinations so the rail reads as a product, not a list', () => {
    const out = html({ active: 'overview' });

    for (const group of SHELL_GROUPS) {
      expect(out).toContain(group.name);
    }
  });

  it('keeps "Go to" honest: it lists real destinations and nothing else', () => {
    const out = html({ active: 'overview' });

    expect(out).toContain('aria-label="Go to a screen"');
    // Closed to begin with. A panel that is open on arrival covers the page.
    expect(out).not.toContain('role="listbox"');
  });
});

/**
 * The dark rail, added 2026-10-24.
 *
 * The rail used to be white on a white page, separated from the content by a
 * single hairline. On the screenshot that prompted the redesign there was no
 * edge anywhere on the screen: navigation, page and cards were one value.
 */
describe('DashboardBar, the rail', () => {
  it('is the one dark surface in the product', () => {
    const out = html({ active: 'overview' });
    expect(out).toContain('bg-rail');
    expect(out).toContain('text-rail-ink');
  });

  it('marks the current screen with a copper edge, not a filled block', () => {
    const out = html({ active: 'overview' });
    const active = out.slice(out.indexOf('data-nav-active="true"'));
    expect(active.slice(0, 700)).toContain('--p-rail-active');
  });

  it('keeps sign out beside the account instead of as a full-width pill', () => {
    const out = html({ active: 'overview' });
    const form = out.slice(out.indexOf('Sign out') - 400, out.indexOf('Sign out'));
    expect(form).not.toContain('w-full');
  });

  it('makes the phone drawer cover the screen instead of floating over half of it', () => {
    const out = html({ active: 'overview' });
    // A partial sheet leaves the page showing through above it, so the menu
    // rows sit on top of the dashboard's own words: two texts in the same
    // place, and the one behind is still readable to anything measuring the
    // page. The drawer owns the whole screen on a phone and becomes the rail
    // again from md up. "Whole screen" is both axes: without `inset-x-0` the
    // fixed column shrank to its widest row, so a tap beside the menu hit the
    // scrim and closed the drawer without opening anything.
    expect(out).toContain('inset-x-0 inset-y-0 max-h-none');
    expect(out).not.toContain('max-h-[80dvh]');
    expect(out).toContain('lg:translate-y-0');
  });

  it('moves focus into the drawer before hiding the page behind it', async () => {
    // Chrome blocks `aria-hidden` (and `inert`) on an ancestor of the focused
    // element -- "Blocked aria-hidden on an element because its descendant
    // retained focus" -- and a drawer is exactly that case: the tap that opened
    // it left focus on the "Open menu" button inside the bar being hidden.
    const { createRoot } = await import('react-dom/client');
    const { act } = await import('react');
    // Flags act() as expected for this renderer; without it React logs a
    // "not configured to support act" warning for every interaction below.
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

    window.matchMedia = ((query: string) => ({
      matches: query.includes('1023px'),
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;

    const main = document.createElement('main');
    main.id = 'app-main';
    document.body.append(main);

    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);

    await act(async () => {
      root.render(
        <DashboardBar active="overview" signOut={false}>
          page
        </DashboardBar>,
      );
    });

    // The component's own bar, found the way the effect finds it. The bar is
    // rendered beside the page rather than inside the render host, so it is
    // matched by its attribute, not by containment.
    const barEl = document.querySelector<HTMLElement>('[data-bar-scrolled]');
    expect(barEl).not.toBeNull();
    const bar = barEl!;

    const opener = host.querySelector<HTMLButtonElement>('button[aria-label^="Open"]');
    expect(opener).not.toBeNull();
    // A real tap focuses the button before it activates it; `.click()` alone
    // does not, and that focus is the whole point of this test.
    await act(async () => {
      opener!.focus();
      opener!.click();
    });

    // The closer is found by its words, the way a person would: the glyph is
    // decorative and "Close navigation" is the button's own text.
    const close =
      Array.from(host.querySelectorAll<HTMLButtonElement>('button')).find((button) =>
        (button.textContent ?? '').includes('Close navigation'),
      ) ?? null;
    expect(close).not.toBeNull();
    // The hidden bar must not hold focus -- that is what Chrome refuses.
    expect(bar.getAttribute('aria-hidden')).toBe('true');
    expect(bar.contains(document.activeElement)).toBe(false);
    expect(document.activeElement).toBe(close);

    await act(async () => {
      close!.click();
    });
    expect(bar.getAttribute('aria-hidden')).toBeNull();
    expect(document.activeElement).toBe(opener);

    await act(async () => {
      root.unmount();
    });
    host.remove();
    bar.remove();
    main.remove();
  });

  it('leaves one close button, and hides the page without deleting it', () => {
    const out = html({ active: 'overview' });

    // The scrim and the drawer's × both called themselves "Close navigation",
    // so voice control and any by-name lookup saw two buttons with one name and
    // could not pick one. A pointer still closes the sheet by tapping the
    // scrim; the × and Escape are the keyboard paths. Exactly one control
    // carries the words.
    expect(out.split('>Close navigation</span>').length - 1).toBe(1);

    // The covered page is taken out of the tab order and out of the
    // accessibility tree by `inert` + `aria-hidden`. It must stay in the
    // document as well: `visibility: hidden` also erased the ledger's own words
    // from text extraction and print, so a fully covered page read as a page
    // that does not exist. It parks above the viewport instead: a fixed
    // element left just below the fold still overlapped the phone drawer's
    // rows in element-rect checks, so -100dvh keeps it clear of every row.
    // Read from the repository root: under the jsdom environment
    // `import.meta.url` is not a file URL, so the sibling path is spelled out.
    const source = readFileSync('components/DashboardBar.tsx', 'utf8');
    expect(source).toContain("el.style.top = '-100dvh'");
    expect(source).not.toContain("style.visibility = 'hidden'");
  });

  it('keeps the top-left outlet switcher borderless with one chevron, unified 36px height, and a aligned rail header', () => {
    const multiSub = html({ active: 'subscription', outlet: OUTLET });
    const singleSub = html({
      active: 'subscription',
      outlet: { outlets: [OUTLET.outlets[0]], activeId: 'r1' },
    });
    const multiOverview = html({ active: 'overview', outlet: OUTLET });

    // Pill embeds the unlayered `.shell-select` reset and draws one SVG chevron.
    expect(multiSub).toContain('class="shell-select ');
    expect(multiSub.split('m6 9 6 6 6-6').length - 1).toBe(1);
    expect(multiSub).toContain('dash-venue-pill group relative inline-flex h-9');
    expect(singleSub).toContain('dash-venue-pill hidden h-9');

    // Breadcrumb chevron appears on subpages for both single- and multi-outlet, not on overview.
    expect(multiSub).toContain('m9 6 6 6-6 6');
    expect(singleSub).toContain('m9 6 6 6-6 6');
    expect(multiOverview).not.toContain('m9 6 6 6-6 6');

    // Rail brand header matches top-bar height + bottom hairline.
    expect(multiSub).toContain('dash-rail-brand shrink-0 border-b border-rail-line');

    // Global CSS clears native select border and background-image chevron for `.shell-select`.
    const css = readFileSync('app/globals.css', 'utf8');
    const ruleStart = css.indexOf('.shell-select {');
    expect(ruleStart).toBeGreaterThan(-1);
    const rule = css.slice(ruleStart, css.indexOf('}', ruleStart));
    expect(rule).toContain('background-image: none;');
    expect(rule).toContain('border: 0;');
    expect(rule).not.toContain('font-size:');
    expect(css).toContain('.dash-venue-pill:has(select:focus-visible)');
  });
});

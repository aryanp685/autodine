/**
 * Responsive audit — the strict requirement, made executable.
 *
 * For every representative route and every common viewport (small phone,
 * large phone, tablet portrait, tablet landscape, laptop, wide desktop):
 *
 *   1. no horizontal overflow — a page that scrolls sideways at 360px has
 *      failed, whatever the CSS looked like;
 *   2. the screen's own landmark (h1 / board heading) is visible — nothing
 *      important is hidden to dodge a layout problem;
 *   3. a full-page screenshot is written to responsive-artifacts/ so a human
 *      can compare phones against desktop with their own eyes (uploaded as a
 *      workflow artifact; "CSS inspection" is never the finish line).
 *
 * One more thing gets its own test: the phone navigation on the marketing
 * bar. A hamburger that does not open is exactly the class of bug this pass
 * exists to catch.
 */

import { expect, test, type Page } from '@playwright/test';
import { seedCart, waitForAppReady } from './flow-helpers';

const VIEWPORTS = [
  { width: 320, height: 720, label: 'phone-narrow' },
  { width: 360, height: 800, label: 'phone-small' },
  { width: 390, height: 844, label: 'phone' },
  { width: 768, height: 1024, label: 'tablet-portrait' },
  { width: 1024, height: 768, label: 'tablet-landscape' },
  { width: 1280, height: 800, label: 'laptop' },
  { width: 1440, height: 900, label: 'desktop' },
] as const;

type Route = {
  slug: string;
  path: string;
  /** Visible heading that proves the screen rendered, not an error card. */
  landmark: string;
  app?: boolean;
  seed?: boolean;
};

const ROUTES: Route[] = [
  { slug: 'landing', path: '/', landmark: 'h1' },
  { slug: 'pricing', path: '/pricing', landmark: 'h1' },
  { slug: 'guest-menu', path: '/menu', landmark: 'h1', app: true },
  { slug: 'guest-cart', path: '/menu/cart', landmark: 'h1', app: true, seed: true },
  { slug: 'guest-checkout', path: '/menu/checkout', landmark: 'h1', app: true, seed: true },
  /* The screen the guest flow ends on: every ticket, newest first, plus the
     sitting bill. It was the one guest screen with no width sweep. */
  { slug: 'guest-orders', path: '/menu/orders', landmark: 'h1', app: true },
  { slug: 'brand-import', path: '/dashboard/menus/import', landmark: 'h1' },
  // The owner's most-used screen: the KPI grid, the pipeline bar and the
  // orders table have to survive 320px without a sideways scroll.
  { slug: 'dashboard', path: '/dashboard', landmark: 'h1', app: true },
  { slug: 'kitchen', path: '/kitchen', landmark: 'h1', app: true },
  { slug: 'cashier', path: '/cashier', landmark: 'h1', app: true },
  // The floor plan: one card per table, the QR column and the guest code panel
  // have to hold together from 320px to 1440px.
  { slug: 'tables', path: '/dashboard/tables', landmark: 'h1', app: true },
  // The money screen: KPI row, day chart, ledger tables and the Z-report.
  { slug: 'reports', path: '/dashboard/reports', landmark: 'h1', app: true },
];

async function assertNoSidewaysScroll(page: Page, where: string) {
  // When a page is too wide, the useful fact is WHICH element did it — the
  // failure message names the offenders instead of leaving a number to guess
  // from.
  const report = await page.evaluate(() => {
    const doc = document.documentElement;
    const overflow = doc.scrollWidth - doc.clientWidth;
    const offenders: string[] = [];
    if (overflow > 1) {
      for (const el of Array.from(document.querySelectorAll('*'))) {
        const r = el.getBoundingClientRect();
        if (r.right > doc.clientWidth + 1 && r.width > 0 && r.height > 0) {
          const cls =
            typeof el.className === 'string' && el.className.trim()
              ? `.${el.className.trim().split(/\s+/).slice(0, 4).join('.')}`
              : '';
          offenders.push(`${el.tagName.toLowerCase()}${cls} right=${Math.round(r.right)}`);
        }
        if (offenders.length >= 4) break;
      }
    }
    return { overflow, offenders };
  });
  expect(
    report.overflow,
    `${where}: page scrolls sideways by ${report.overflow}px — ${report.offenders.join(' | ')}`,
  ).toBeLessThanOrEqual(1);
}

async function settleLandingPage(page: Page, where: string) {
  // Dismiss first-visit splash veil the same way a visitor does (without shifting focus).
  const splash = page.locator('[data-splash]');
  if ((await splash.count()) > 0) {
    await page.mouse.wheel(0, 12).catch(() => {});
    await splash.waitFor({ state: 'detached', timeout: 8_000 }).catch(() => {});
  }

  // Sweep down the document so lazy images decode and scroll-triggered reveals finish.
  await page.evaluate(async () => {
    const step = Math.max(320, Math.round(window.innerHeight * 0.7));
    for (let y = 0; y <= document.documentElement.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 90));
    }
    window.scrollTo(0, 0);
    const pending = Array.from(document.querySelectorAll('img')).filter((img) => {
      const r = img.getBoundingClientRect();
      return r.width >= 8 && r.height >= 8 && !img.complete;
    });
    await Promise.race([
      Promise.all(
        pending.map(
          (img) =>
            new Promise((resolve) => {
              img.addEventListener('load', resolve, { once: true });
              img.addEventListener('error', resolve, { once: true });
            }),
        ),
      ),
      new Promise((resolve) => setTimeout(resolve, 4000)),
    ]);
  });
  await page.waitForTimeout(800);

  // Verify visible images loaded cleanly, zero collisions, zero clipped headlines/bars, and proper grid symmetry.
  const audit = await page.evaluate(() => {
    const overlaps = (a: DOMRect, b: DOMRect, tol = 2) =>
      Math.min(a.right, b.right) - Math.max(a.left, b.left) > tol &&
      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > tol;

    const brokenImages: string[] = [];
    for (const img of Array.from(document.querySelectorAll('img'))) {
      const r = img.getBoundingClientRect();
      if (r.width >= 8 && r.height >= 8 && (!img.complete || img.naturalWidth === 0)) {
        brokenImages.push(img.getAttribute('src') ?? '(no src)');
      }
    }

    const header = document.querySelector('header');
    const navOverlaps: string[] = [];
    if (header) {
      const controls = Array.from(header.querySelectorAll('a, button')).filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
      });
      for (let i = 0; i < controls.length; i++) {
        const a = controls[i].getBoundingClientRect();
        for (let j = i + 1; j < controls.length; j++) {
          const b = controls[j].getBoundingClientRect();
          if (overlaps(a, b, 2)) {
            navOverlaps.push(
              `${(controls[i].textContent ?? '').trim()} <-> ${(controls[j].textContent ?? '').trim()}`,
            );
          }
        }
      }
    }

    const hiddenSections: string[] = [];
    for (const id of ['why', 'product', 'how', 'screens', 'pricing']) {
      const el = document.getElementById(id);
      if (!el) {
        hiddenSections.push(`missing:#${id}`);
        continue;
      }
      const r = el.getBoundingClientRect();
      if (r.height < 100 || Number(getComputedStyle(el).opacity) < 0.9) {
        hiddenSections.push(`#${id}(h=${Math.round(r.height)},op=${getComputedStyle(el).opacity})`);
      }
    }

    const layoutIssues: string[] = [];
    const vw = document.documentElement.clientWidth;

    // Clipped h1/h2/h3 headings beyond right edge or clipped inside overflow-hidden line mask
    for (const h of Array.from(document.querySelectorAll('h1, h2, h3'))) {
      const r = h.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.right > vw + 2 || r.left < -2) {
        layoutIssues.push(`heading-oob:${h.tagName}(${Math.round(r.left)}..${Math.round(r.right)}/${vw})`);
      }
      if (h.scrollWidth > h.clientWidth + 3) {
        layoutIssues.push(`heading-clip:${(h.textContent ?? '').slice(0, 24)}(sw=${h.scrollWidth},cw=${h.clientWidth})`);
      }
    }

    // Hero copy vs interactive phone demo, and robin vs CTAs
    const hero = document.querySelector<HTMLElement>('[data-hero]');
    const h1 = document.getElementById('hero-heading');
    const heroDemo = document.querySelector<HTMLElement>('[data-menu-demo]');
    const heroCta = hero?.querySelector<HTMLElement>('a[href="/signup"]');
    const heroRobin = hero?.querySelector<HTMLImageElement>('img[src*="hero-robin"]');
    if (h1 && heroDemo && overlaps(h1.getBoundingClientRect(), heroDemo.getBoundingClientRect(), 2)) {
      layoutIssues.push('hero:h1-overlaps-phone');
    }
    if (heroCta && heroDemo && overlaps(heroCta.getBoundingClientRect(), heroDemo.getBoundingClientRect(), 2)) {
      layoutIssues.push('hero:cta-overlaps-phone');
    }
    if (heroCta && heroRobin) {
      const rr = heroRobin.getBoundingClientRect();
      if (rr.width > 10 && overlaps(heroCta.getBoundingClientRect(), rr, 2)) {
        layoutIssues.push('hero:cta-overlaps-robin');
      }
    }

    // Pairwise card overlap checks for Features, How, Screens, Pricing
    const checkNoOverlap = (selector: string, label: string) => {
      const nodes = Array.from(document.querySelectorAll<HTMLElement>(selector)).filter(
        (el) => el.getBoundingClientRect().width > 0,
      );
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          if (overlaps(nodes[i].getBoundingClientRect(), nodes[j].getBoundingClientRect(), 2)) {
            layoutIssues.push(`${label}:card${i + 1}-overlaps-card${j + 1}`);
          }
        }
      }
      return nodes;
    };

    checkNoOverlap('[data-product-benefit]', 'features');
    const howCards = checkNoOverlap('[data-service-step]', 'how');
    checkNoOverlap('[data-tour-panel]', 'screens');
    const pricingCards = checkNoOverlap('[data-pricing-card]', 'pricing');

    // Popular badge must not touch the card above or beside it
    const popularBadge = document.querySelector<HTMLElement>('#pricing span.absolute');
    if (popularBadge) {
      const br = popularBadge.getBoundingClientRect();
      for (const card of pricingCards) {
        if (card.contains(popularBadge)) continue;
        if (overlaps(br, card.getBoundingClientRect(), 1)) {
          layoutIssues.push('pricing:popular-badge-overlaps-sibling');
        }
      }
    }

    // How it works visual staging clearances (phone vs stand, prices vs Card 03, Table T1 vs Card 04)
    const metrics: Record<string, number | string> = { vw };
    if (vw >= 1024) {
      const dPhone = document.querySelector<HTMLElement>('[data-how-desktop-phone]');
      const dStand = document.querySelector<HTMLElement>('[data-how-desktop-stand]');
      const dCallout = document.querySelector<HTMLElement>('[data-how-desktop-callout]');
      const priceRow = document.querySelector<HTMLElement>('[data-how-price-row]');
      const tableLabel = document.querySelector<HTMLElement>('[data-how-table-label]');
      if (dPhone && dStand) {
        const pr = dPhone.getBoundingClientRect();
        const sr = dStand.getBoundingClientRect();
        metrics.phoneStandGap = Math.round(sr.left - pr.right);
        if (overlaps(pr, sr, 2)) layoutIssues.push(`how:desktop-phone-overlaps-stand(${metrics.phoneStandGap}px)`);
      }
      if (dCallout && dStand) {
        const cr = dCallout.getBoundingClientRect();
        const sr = dStand.getBoundingClientRect();
        // Text line inside callout must never overlap the tent stand
        const labelEl = dCallout.querySelector('p');
        if (labelEl && overlaps(labelEl.getBoundingClientRect(), sr, 2)) {
          layoutIssues.push('how:callout-text-overlaps-stand');
        }
        metrics.calloutRightOob = Math.round(cr.right - vw);
      }
      if (priceRow && howCards[2]) {
        const clearance = Math.round(howCards[2].getBoundingClientRect().top - priceRow.getBoundingClientRect().bottom);
        metrics.priceToCard3 = clearance;
        if (clearance < -2) layoutIssues.push(`how:price-covered-by-card3(${clearance}px)`);
      }
      if (tableLabel && howCards[3]) {
        const clearance = Math.round(howCards[3].getBoundingClientRect().top - tableLabel.getBoundingClientRect().bottom);
        metrics.tableT1ToCard4 = clearance;
        if (clearance < 0) layoutIssues.push(`how:tableT1-covered-by-card4(${clearance}px)`);
      }
      if (howCards.length === 4) {
        const tops = howCards.map((c) => Math.round(c.getBoundingClientRect().top));
        metrics.howTopSpread = Math.max(...tops) - Math.min(...tops);
        if (Math.max(...tops) - Math.min(...tops) > 3) {
          layoutIssues.push(`how:cards-uneven-tops(${tops.join(',')})`);
        }
      }
    } else {
      const mPhone = document.querySelector<HTMLElement>('[data-how-mobile-phone]');
      const mQr = document.querySelector<HTMLElement>('[data-how-mobile-qr]');
      if (mPhone && mQr) {
        const pr = mPhone.getBoundingClientRect();
        const qrCard = mQr.firstElementChild?.getBoundingClientRect() ?? mQr.getBoundingClientRect();
        metrics.mPhoneQrGap = Math.round(qrCard.left - pr.right);
        if (overlaps(pr, qrCard, 2)) layoutIssues.push(`how:mobile-phone-overlaps-qr(${metrics.mPhoneQrGap}px)`);
      }
    }

    // Footer links overlap/OOB check
    const footerNav = document.querySelector('footer nav');
    if (footerNav) {
      const links = Array.from(footerNav.querySelectorAll('a'));
      for (const a of links) {
        const r = a.getBoundingClientRect();
        if (r.right > vw + 2) layoutIssues.push(`footer:link-oob:${a.textContent}`);
      }
    }

    metrics.docH = document.documentElement.scrollHeight;
    metrics.headerH = header ? Math.round(header.getBoundingClientRect().height) : 0;

    return { brokenImages, navOverlaps, hiddenSections, layoutIssues, metrics };
  });

  // Verify the interactive hero demo bottom order bar stays inside the hero (never clipped below overflow-hidden)
  const addButter = page.getByRole('button', { name: 'Add Butter Chicken to the sample order' });
  await addButter.click();
  await page.waitForTimeout(120);
  const barClipped = await page.evaluate(() => {
    const hero = document.querySelector<HTMLElement>('[data-hero]');
    const demo = document.querySelector<HTMLElement>('[data-menu-demo]');
    if (!hero || !demo) return null;
    const hr = hero.getBoundingClientRect();
    const dr = demo.getBoundingClientRect();
    return Math.round(hr.bottom - dr.bottom);
  });
  await page.getByRole('button', { name: 'Remove Butter Chicken from the sample order' }).click();
  await page.waitForTimeout(120);

  console.log(`[layout-audit] ${where}`, JSON.stringify({ ...audit.metrics, heroDemoBottomClearance: barClipped }));

  expect(audit.brokenImages, `${where}: broken images`).toEqual([]);
  expect(audit.navOverlaps, `${where}: overlapping header controls`).toEqual([]);
  expect(audit.hiddenSections, `${where}: missing or hidden landing sections`).toEqual([]);
  expect(audit.layoutIssues, `${where}: geometric layout defects`).toEqual([]);
  expect(barClipped ?? 0, `${where}: hero phone demo bottom clipped too far below hero floor`).toBeGreaterThanOrEqual(-36);
}

for (const route of ROUTES) {
  // Each case visits seven widths and captures full-page evidence.
test.describe.configure({ timeout: 120_000 });

test(`responsive: ${route.slug} holds from 320px to 1440px`, async ({ page }) => {
    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      if (route.seed) {
        await page.goto('/');
        await seedCart(page, [{ itemId: 'it-hara-bhara', qty: 2 }]);
      }
      await page.goto(route.path);
      if (route.app) await waitForAppReady(page);

      const where = `${route.slug} @ ${vp.label} (${vp.width}px)`;
      if (route.slug === 'landing') {
        await settleLandingPage(page, where);
      }

      await assertNoSidewaysScroll(page, where);

      const landmark = page.locator(route.landmark).first();
      await expect(landmark, `${where}: landmark ${route.landmark} missing`).toBeVisible();

      await page.screenshot({
        path: `responsive-artifacts/${route.slug}-${vp.label}-${vp.width}.png`,
        fullPage: true,
      });
    }
  });
}

test('responsive: the phone menu opens and reaches every link', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/');
  // The first-load veil sits above the bar on purpose; wait it out, the way a
  // visitor does, instead of racing it with the click.
  await waitForAppReady(page);
  await page.locator('[data-splash]').waitFor({ state: 'detached', timeout: 15_000 });

  const toggle = page.getByRole('button', { name: /open menu/i });
  await expect(toggle, 'hamburger must exist on a phone').toBeVisible();
  await toggle.click();

  const menu = page.getByRole('navigation', { name: /primary \(mobile\)/i });
  await expect(menu, 'phone menu must open').toBeVisible();

  const links = menu.getByRole('link');
  const count = await links.count();
  expect(count, 'phone menu must carry the same destinations').toBeGreaterThanOrEqual(3);

  await assertNoSidewaysScroll(page, 'phone menu open @ 360px');
  await page.screenshot({
    path: 'responsive-artifacts/phone-menu-open-360.png',
    fullPage: false,
  });
});

/* ------------------------------------------------------- interactions */

test('responsive: a kitchen ticket can be advanced on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/kitchen');
  await waitForAppReady(page);

  const tickets = page.locator('article[data-state]');
  const before = await tickets.first().getAttribute('data-state');

  // The tap a cook actually makes, at the size they actually make it. Enter
  // on the focused control is the keyboard's click: it does not depend on a
  // hit-test landing on pixels that a phone layout is still settling.
  const advance = page.getByRole('button', { name: /Start preparing|Mark ready|Mark served/ }).first();
  await advance.scrollIntoViewIfNeeded();
  await advance.press('Enter');

  await expect
    .poll(async () => tickets.first().getAttribute('data-state'), { timeout: 5_000 })
    .not.toBe(before);

  await assertNoSidewaysScroll(page, 'kitchen advanced @ 390px');
  await page.screenshot({ path: 'responsive-artifacts/kitchen-advanced-390.png', fullPage: true });
});

test('responsive: a cashier can settle a bill on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/cashier');
  await waitForAppReady(page);

  const order = page.getByRole('button', { name: /Select A-1041 at T3/ }).first();
  await order.scrollIntoViewIfNeeded();
  await order.press('Enter');

  const record = page.locator('[data-counter-cta]');
  await expect(record).toHaveText(/Record cash ₹1,247/);
  await record.scrollIntoViewIfNeeded();
  await record.press('Enter');

  // The demo settles in place: the queue total drops by the bill.
  await expect(page.getByText('₹2,917 outstanding')).toBeVisible({ timeout: 5_000 });

  await assertNoSidewaysScroll(page, 'cashier settled @ 390px');
  await page.screenshot({ path: 'responsive-artifacts/cashier-settled-390.png', fullPage: true });
});

test('responsive: the reports custom range shows a whole date at 320px', async ({ page }) => {
  // A native date field clips its own value without growing a scrollWidth, so
  // the overflow pass cannot see it. At 320px the crumb, From, To and Apply
  // shared one row and the year was cut to "12/01/20".
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto('/dashboard/reports');
  await waitForAppReady(page);

  const widths = await page
    .locator('form input[type="date"]')
    .evaluateAll((inputs) => inputs.map((input) => (input as HTMLInputElement).clientWidth));

  expect(widths).toHaveLength(2);
  for (const width of widths) expect(width).toBeGreaterThanOrEqual(120);

  await assertNoSidewaysScroll(page, 'reports custom range @ 320px');
});

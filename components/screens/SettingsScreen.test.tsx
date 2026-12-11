import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

/**
 * The markup an owner, a cashier, a signed-out visitor and a database-less
 * deployment actually get from Settings.
 *
 * The actions are stubbed: a 'use server' module cannot be imported outside
 * Next's build, and what is under test here is which controls appear, what
 * they say, and what they refuse to claim.
 */

const mocks = vi.hoisted(() => ({
  action: (name: string) => {
    const fn = () => {};
    Object.defineProperty(fn, 'name', { value: name });
    return fn;
  },
}));

vi.mock('@/app/(staff)/dashboard/settings/gst-actions', () => ({
  saveGstAction: mocks.action('saveGstAction'),
}));

vi.mock('@/app/(staff)/dashboard/settings/printer-actions', () => ({
  savePrinterAction: mocks.action('savePrinterAction'),
  deletePrinterAction: mocks.action('deletePrinterAction'),
  reportPrinterStatusAction: mocks.action('reportPrinterStatusAction'),
}));

vi.mock('@/app/(staff)/dashboard/settings/actions', () => ({
  saveDetailsAction: mocks.action('saveDetailsAction'),
  saveTaxAction: mocks.action('saveTaxAction'),
  saveBillingDefaultsAction: mocks.action('saveBillingDefaultsAction'),
  saveCouponAction: mocks.action('saveCouponAction'),
  toggleCouponAction: mocks.action('toggleCouponAction'),
  saveOnlinePaymentsAction: mocks.action('saveOnlinePaymentsAction'),
  saveUpiAction: mocks.action('saveUpiAction'),
  saveGuestVerificationAction: mocks.action('saveGuestVerificationAction'),
  saveOperatingModeAction: mocks.action('saveOperatingModeAction'),
}));

import { SettingsScreen } from './SettingsScreen';
import type { SettingsScreenData } from '@/lib/db/settings-screen';

function data(over: Partial<SettingsScreenData> = {}): SettingsScreenData {
  return {
    role: 'owner',
    canEdit: true,
    details: {
      name: 'Maddi',
      tagline: 'Bombay street food',
      address: '12 Baner Road, Pune',
      phone: '+91 98765 43210',
      gstin: '22AAAAA0000A1Z5',
      slug: 'maddi',
    },
    taxRateBps: 1800,
    guestVerificationMode: 'code',
    timezone: 'Asia/Kolkata',
    publicMenuUrl: 'https://autodine.example/menu?s=maddi',
    publicMenuSvg: '<svg role="img" aria-label="QR"></svg>',
    publishedMenus: 1,
    totalMenus: 1,
    outlets: [{ id: 'r-1', name: 'Maddi', role: 'owner' }],
    activeOutletId: 'r-1',
    gst: {
      ready: true,
      mode: 'off',
      regularProfile: 'other_than_specified_premises',
      gstin: '',
      legalName: '',
      tradeName: '',
      address: '',
      stateCode: '',
      pan: '',
      registrationType: 'regular',
      compositionAcknowledged: false,
      specifiedPremisesAttested: false,
      specifiedPremisesEffectiveFrom: '2025-04-01',
      offDeclared: false,
      offDeclaredAt: null,
      precedingFyTurnoverRupees: '',
      einvoiceLocation: '',
      einvoicePincode: '',
      einvoiceHsnSac: '',
      configVersion: 0,
      updatedAt: null,
    },
    ...over,
  };
}

describe('SettingsScreen', () => {
  it('shows the saved values and the tax example the bill would charge', () => {
    const html = renderToStaticMarkup(<SettingsScreen data={data()} />);

    expect(html).toContain('value="Maddi"');
    expect(html).toContain('value="maddi"');
    expect(html).toContain('22AAAAA0000A1Z5');
    // 18% on a ₹100 dish, computed with the same rounding as the order.
    expect(html).toContain('₹118');
    expect(html).toContain('₹18');
  });

  it('renders a real, scannable code — not a placeholder chip', () => {
    const html = renderToStaticMarkup(<SettingsScreen data={data()} />);
    expect(html).toContain('aria-label="QR"');
    expect(html).toContain('https://autodine.example/menu?s=maddi');
  });

  it('says so when the code could not be drawn instead of drawing a fake one', () => {
    const html = renderToStaticMarkup(<SettingsScreen data={data({ publicMenuSvg: null })} />);
    expect(html).toContain('could not be drawn');
    expect(html).not.toContain('aria-label="QR"');
  });

  it('warns that a QR on an unpublished menu opens an empty page', () => {
    const html = renderToStaticMarkup(
      <SettingsScreen data={data({ publishedMenus: 0, totalMenus: 2 })} />
    );
    expect(html).toContain('Nothing to show yet');
    expect(html).toContain('Publish one menu');
  });

  it('does not warn when a menu is published', () => {
    const html = renderToStaticMarkup(<SettingsScreen data={data()} />);
    expect(html).not.toContain('Nothing to show yet');
  });

  it('tells everyone when tax is 0%, because that bill silently charges nothing', () => {
    const html = renderToStaticMarkup(<SettingsScreen data={data({ taxRateBps: 0 })} />);
    expect(html).toContain('Tax is 0%');
  });

  it('keeps billing settings owner-only while managers can edit ordinary details', () => {
    const html = renderToStaticMarkup(<SettingsScreen data={data({ role: 'manager' })} />);
    const gstinInput = html.match(/<input[^>]*id="settings-gstin"[^>]*>/)?.[0] ?? '';
    const taxInput = html.match(/<input[^>]*id="settings-tax"[^>]*>/)?.[0] ?? '';
    const addressInput = html.match(/<input[^>]*name="address"[^>]*>/)?.[0] ?? '';

    expect(gstinInput).toMatch(/\sdisabled(?:\s|=|\/?>)/);
    expect(taxInput).toMatch(/\sdisabled(?:\s|=|\/?>)/);
    expect(addressInput).not.toMatch(/\sdisabled(?:\s|=|\/?>)/);
  });

  it('allows managers to edit the GST configuration that its RLS policy permits', () => {
    const current = data();
    const html = renderToStaticMarkup(
      <SettingsScreen
        data={data({
          role: 'manager',
          gst: { ...current.gst, mode: 'regular', gstin: '27AAAAA0000A1Z2' },
        })}
      />,
    );
    const gstConfigInput = html.match(/<input[^>]*id="gst-gstin"[^>]*>/)?.[0] ?? '';

    expect(gstConfigInput).toContain('value="27AAAAA0000A1Z2"');
    expect(gstConfigInput).not.toMatch(/\sdisabled(?:\s|=|\/?>)/);
  });

  it('disables every control for a role that cannot write', () => {
    const html = renderToStaticMarkup(
      <SettingsScreen data={data({ role: 'cashier', canEdit: false })} />
    );

    expect(html).toContain('Read-only for your role');
    expect(html).toContain('cashier');
    // The values are still readable — the tax on a bill is never a mystery.
    expect(html).toContain('value="Maddi"');
    expect(html).toContain('disabled');
    const operatingModeInput = html.match(/<input[^>]*name="operatingMode"[^>]*>/)?.[0] ?? '';
    const couponStartDate = html.match(/<input[^>]*id="coupon-from"[^>]*>/)?.[0] ?? '';
    expect(operatingModeInput).toMatch(/\sdisabled(?:\s|=|\/?>)/);
    expect(couponStartDate).toMatch(/\sdisabled(?:\s|=|\/?>)/);
    // The confirmation checkbox only exists for someone who could act on it.
    expect(html).not.toContain('name="slugConfirm"');
  });

  describe('online payment', () => {
    it('is gone from settings: the gateway was removed from customer ordering', () => {
      const html = renderToStaticMarkup(<SettingsScreen data={data()} />);

      expect(html).not.toContain('Online payment');
      expect(html).not.toContain('name="onlinePayments"');
      expect(html).not.toContain('No gateway keys');
    });
  });

  it('gives the public menu link a real copy button and keeps the print card off screen', () => {
    const html = renderToStaticMarkup(<SettingsScreen data={data()} />);

    // Both a link to open and a button to copy: the two things people do
    // with a menu URL.
    expect(html).toContain('href="https://autodine.example/menu?s=maddi"');
    expect(html).toContain('Copy link');
    expect(html).toContain('type="button"');
    // The printed menu card is in the DOM for window.print(), and hidden on
    // screen so Settings does not show a second identical card at the bottom.
    expect(html).toContain('data-print-sheet');
    // ...and it is the only thing that prints.
    expect(html).toContain('print:hidden');
  });

  it('shows the sign-in prompt and no form at all when blocked', () => {
    const html = renderToStaticMarkup(
      <SettingsScreen data={data({ blocked: 'signed-out', canEdit: false })} />
    );

    expect(html).toContain('Sign in to see this screen');
    expect(html).not.toContain('name="taxRate"');
    expect(html).not.toContain('name="name"');
  });

  it('renders a disabled, empty form when the database is not connected', () => {
    const html = renderToStaticMarkup(<SettingsScreen data={null} />);

    expect(html).toContain('The database is not connected');
    expect(html).toContain('disabled');
    // No fictional restaurant may be filled in: this form writes.
    expect(html).not.toContain('value="Saffron');
  });

  it('never prints the demo restaurant into the settings form', () => {
    const html = renderToStaticMarkup(<SettingsScreen data={null} />);
    expect(html).not.toContain('Maddi');
  });

  it('carries the admin error into the page', () => {
    const html = renderToStaticMarkup(
      <SettingsScreen data={data()} error="That web address is already used by another restaurant." />
    );
    expect(html).toContain('Nothing was saved');
    expect(html).toContain('already used by another restaurant');
  });

  it('lists every outlet and marks the one the dashboard is showing', () => {
    const html = renderToStaticMarkup(
      <SettingsScreen
        data={data({
          outlets: [
            { id: 'r-1', name: 'Maddi', role: 'owner' },
            { id: 'r-2', name: 'Maddi Baner', role: 'owner' },
          ],
          activeOutletId: 'r-2',
        })}
      />
    );

    expect(html).toContain('Outlets');
    expect(html).toContain('Maddi');
    expect(html).toContain('Maddi Baner');
    expect(html).toContain('Open now');
    expect(html).toContain('action="/dashboard/outlet/new"');
  });

  it('offers no add-outlet form to a role that cannot own one', () => {
    const html = renderToStaticMarkup(<SettingsScreen data={data({ role: 'cashier', canEdit: false })} />);

    expect(html).toContain('Outlets');
    expect(html).not.toContain('action="/dashboard/outlet/new"');
    expect(html).toContain('Only an owner can add an outlet');
  });
});

/**
 * The save result used to render once, at the top of a page that is five forms
 * tall. Saving the UPI details -- the last form -- wrote its confirmation
 * above the fold, so from where the owner was standing nothing happened at
 * all. The answer now follows them down the page.
 */
describe('Settings, where the save result lands', () => {
  it('pins the notice under the app bar instead of leaving it off-screen', () => {
    const html = renderToStaticMarkup(<SettingsScreen data={data()} notice="Saved the tax rate." />);

    expect(html).toContain('sticky top-14');
    expect(html).toContain('Saved the tax rate.');
  });

  it('pins an error the same way, because a failed save is the one you must see', () => {
    const html = renderToStaticMarkup(<SettingsScreen data={data()} error="That tax rate is not valid." />);

    expect(html).toContain('sticky top-14');
    expect(html).toContain('Nothing was saved.');
  });

  it('draws no banner at all when there is nothing to report', () => {
    const html = renderToStaticMarkup(<SettingsScreen data={data()} />);
    expect(html).not.toContain('sticky top-14');
  });

  it('puts the QR aside beside the forms from a laptop width (1280px+ alongside the 244px rail)', () => {
    const html = renderToStaticMarkup(<SettingsScreen data={data()} />);
    expect(html).toContain('xl:grid-cols-[minmax(0,1fr)_318px]');
  });
});

/**
 * THE REDESIGN
 *
 * The screen is five forms that write to one row, and the audit found it had
 * drifted in the two ways a long screen always does: nine hand-drawn callouts
 * wearing four different shapes, and a page index that did not exist, on a page
 * five cards tall.
 */
const count = (haystack: string, needle: string) => haystack.split(needle).length - 1;

describe('Settings, the redesign', () => {
  it('gives the page an index, and every anchor in it lands somewhere', () => {
    const html = renderToStaticMarkup(<SettingsScreen data={data()} />);
    const anchors = [...html.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]);
    const ids = new Set([...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]));

    // Nine since Operating path & POS arrived: an index entry that scrolls nowhere is how
    // a long page stops being navigable.
    expect(anchors).toHaveLength(9);
    expect(anchors).toContain('settings-people');
    expect(anchors).toContain('settings-coupons');
    expect(anchors).toContain('settings-printers');
    expect(anchors).toContain('settings-operating-mode');
    expect(anchors).toContain('settings-operations');
    for (const anchor of anchors) expect(ids.has(anchor)).toBe(true);
  });

  it('briefs the four questions the page exists to answer, from the same row it saves to', () => {
    const html = renderToStaticMarkup(<SettingsScreen data={data()} />);

    // The menu cell, the tax cell, the printer cell and the team cell.
    expect(html).toContain('1 of 1 live');
    expect(html).toContain('Tax');
    expect(html).toContain('18%');
    expect(html).toContain('Browser print');
    expect(html).toContain('Team');
  });

  it('explains which of several invoice printers is selected and the browser-print fallback', () => {
    const html = renderToStaticMarkup(
      <SettingsScreen
        data={data({
          printers: [
            {
              id: 'p-1',
              name: 'Front counter',
              role: 'counter',
              printerType: 'thermal',
              connectionType: 'network_tcp',
              paperWidth: '80mm',
              bridgePrinterName: null,
              networkHost: '192.168.1.120',
              networkPort: 9100,
              isDefault: true,
              autoPrintOnClose: true,
              stationKey: null,
              autoPrintKot: false,
              status: 'offline',
              lastSeenAt: '2026-12-04T08:30:00.000Z',
              lastError: 'connection refused',
            },
            {
              id: 'p-2',
              name: 'Office PDF',
              role: 'office',
              printerType: 'a4',
              connectionType: 'browser_os',
              paperWidth: 'a4',
              bridgePrinterName: null,
              networkHost: null,
              networkPort: null,
              isDefault: false,
              autoPrintOnClose: true,
              stationKey: null,
              autoPrintKot: false,
              status: 'untested',
              lastSeenAt: null,
              lastError: null,
            },
          ],
        })}
      />,
    );

    expect(html).toContain('Several printers are marked for invoice-on-close.');
    expect(html).toContain('Front counter is the only target used');
    expect(html).toContain('Extra auto-print flag (ignored)');
    expect(html).toContain('If Browser/OS is selected instead, the invoice opens for manual printing rather than starting a print job.');
    expect(html).toContain('last reported status is Offline or Untested');
    expect(html).toContain('Offline or Untested does not deactivate a saved printer.');
    expect(html).toContain('Not checked yet');
    expect(html).toContain('Last checked');
    const autoPrintCheckbox = html.match(/<input[^>]*name="autoPrintOnClose"[^>]*>/)?.[0] ?? '';
    expect(autoPrintCheckbox).not.toMatch(/\schecked(?:\s|=|\/?>)/);
  });

  it('shows coupon money, expiry and effective state without rounding paise away', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-04T12:00:00.000Z'));
    const html = renderToStaticMarkup(
      <SettingsScreen
        data={data({
          coupons: [
            {
              id: 'c-1',
              code: 'HALFRUPEE',
              description: 'Small-value offer',
              discountType: 'flat',
              discountValue: 5050,
              minOrderPaise: 1050,
              maxDiscountPaise: 250,
              maxUses: 100,
              usesCount: 4,
              validFrom: null,
              validUntil: '2026-12-31T18:29:59.999Z',
              isActive: true,
            },
            {
              id: 'c-2',
              code: 'OLDNEWS',
              description: '',
              discountType: 'flat',
              discountValue: 5000,
              minOrderPaise: 0,
              maxDiscountPaise: null,
              maxUses: null,
              usesCount: 0,
              validFrom: null,
              validUntil: '2026-11-30T18:29:59.999Z',
              isActive: true,
            },
            {
              id: 'c-3',
              code: 'USEDUP',
              description: '',
              discountType: 'percent',
              discountValue: 1000,
              minOrderPaise: 0,
              maxDiscountPaise: null,
              maxUses: 5,
              usesCount: 5,
              validFrom: null,
              validUntil: null,
              isActive: true,
            },
            {
              id: 'c-4',
              code: 'PAUSED',
              description: '',
              discountType: 'percent',
              discountValue: 1000,
              minOrderPaise: 0,
              maxDiscountPaise: null,
              maxUses: null,
              usesCount: 0,
              validFrom: null,
              validUntil: null,
              isActive: false,
            },
            {
              id: 'c-5',
              code: 'BLOCKED',
              description: '',
              discountType: 'percent',
              discountValue: 1000,
              minOrderPaise: 0,
              maxDiscountPaise: null,
              maxUses: 5,
              usesCount: 5,
              validFrom: null,
              validUntil: '2026-11-30T18:29:59.999Z',
              isActive: false,
            },
            {
              id: 'c-6',
              code: 'COMINGSOON',
              description: '',
              discountType: 'percent',
              discountValue: 1000,
              minOrderPaise: 0,
              maxDiscountPaise: null,
              maxUses: null,
              usesCount: 0,
              validFrom: '2026-12-10T18:30:00.000Z',
              validUntil: null,
              isActive: true,
            },
          ],
        })}
      />,
    );
    vi.useRealTimers();

    expect(html).toContain('₹50.50 off');
    expect(html).toContain('Min ₹10.50');
    expect(html).toContain('Cap ₹2.50');
    expect(html).toContain('Expires 31 Dec 2026');
    expect(html).toContain('Starts 11 Dec 2026');
    expect(html).toContain('Scheduled');
    expect(html).toContain('Expired');
    expect(html).toContain('Usage limit reached');
    expect(html).toContain('>Paused<');
    expect(html).toContain('with a future expiry date and a higher usage limit to reactivate.');
    expect(html).toContain('1 ready');
  });

  it('does not show a false empty coupon list or allow edits after the list read fails', () => {
    const html = renderToStaticMarkup(
      <SettingsScreen data={data({ coupons: [], couponsUnavailable: 'The promo code list could not be loaded.' })} />,
    );
    const codeInput = html.match(/<input[^>]*id="coupon-code"[^>]*>/)?.[0] ?? '';
    const startDateInput = html.match(/<input[^>]*id="coupon-from"[^>]*>/)?.[0] ?? '';

    expect(html).toContain('Promo codes could not be loaded.');
    expect(html).not.toContain('No promo codes yet.');
    expect(codeInput).toMatch(/\sdisabled(?:\s|=|\/?>)/);
    expect(startDateInput).toMatch(/\sdisabled(?:\s|=|\/?>)/);
  });

  it('shows printer reads as unavailable and blocks config changes rather than claiming no printers', () => {
    const html = renderToStaticMarkup(
      <SettingsScreen data={data({ printers: [], printersUnavailable: 'Saved printer list could not be read.' })} />,
    );
    const printerName = html.match(/<input[^>]*id="printer-name"[^>]*>/)?.[0] ?? '';

    expect(html).toContain('Unavailable');
    expect(html).toContain('Saved printer settings could not be read.');
    expect(html).not.toContain('No logical printers saved yet.');
    expect(printerName).toMatch(/\sdisabled(?:\s|=|\/?>)/);
  });

  it('disables POS handoff edits after its saved settings could not be read', () => {
    const html = renderToStaticMarkup(
      <SettingsScreen data={data({ posIntegrationUnavailable: 'POS handoff settings could not be loaded.' })} />,
    );
    const webhookInput = html.match(/<input[^>]*id="settings-pos-webhook"[^>]*>/)?.[0] ?? '';
    const operatingModeButton = [...html.matchAll(/<button[^>]*>Save operating mode<\/button>/g)]
      .map((match) => match[0])
      .join('');

    expect(html).toContain('POS handoff settings could not be read.');
    expect(webhookInput).toMatch(/\sdisabled(?:\s|=|\/?>)/);
    expect(operatingModeButton).toMatch(/\sdisabled(?:\s|=|\/?>)/);
  });

  it('does not try to load owner-only operational telemetry for a cashier', () => {
    const html = renderToStaticMarkup(<SettingsScreen data={data({ role: 'cashier', canEdit: false })} />);

    expect(html).toContain('Operational incidents and delivery telemetry are limited to the owner and managers.');
    expect(html).not.toContain('Nothing is open right now.');
  });

  it('turns the menu fact into a warning when nothing is published', () => {
    const html = renderToStaticMarkup(
      <SettingsScreen data={data({ publishedMenus: 0, totalMenus: 2 })} />
    );

    expect(html).toContain('Nothing live');
    expect(html).toContain('data-tone="due"');
    expect(html).not.toContain('1 of 1 live');
  });

  it('groups the five forms under three named sections', () => {
    const html = renderToStaticMarkup(<SettingsScreen data={data()} />);

    expect(html).toContain('What guests see');
    expect(html).toContain('What the bill charges');
    expect(html).toContain('Outlets &amp; account');
  });

  it('gives every form the same commit button', () => {
    // Nine commit buttons: Restaurant details, Tax, GST mode, Add outlet,
    // Bill charges & round-off, Guest verification, Save promo code, Save printer,
    // and Save operating mode.
    const html = renderToStaticMarkup(<SettingsScreen data={data()} />);
    expect(count(html, 'bg-[var(--p-accent)] text-[var(--p-on-ink)]')).toBe(9);
    expect(html).toContain('Save operating mode');
    expect(html).toContain('Mode A · Alongside an existing POS');
    expect(html).toContain('Mode B · Primary operating system');
    expect(html).toContain('Save printer');
    expect(html).toContain('Save promo code');
    expect(html).toContain('Mode 1 · Normal Billing (GST Disabled)');
    expect(html).toContain('Mode 2 · GST Billing (GST Enabled)');
    expect(html).toContain('FSSAI license number');
    expect(html).toContain('Bill footer / thank-you note');
    expect(html).toContain('Bill charges &amp; round-off');
  });

  it('draws no hand-made alert boxes any more', () => {
    const html = renderToStaticMarkup(<SettingsScreen data={data()} error="Nope." />);

    // The raw alert-token callout is what the five other shapes were built
    // from; everything goes through Notice's tone now.
    expect(html).not.toContain('bg-[var(--alert)]/8');
    expect(html).toContain('role="alert"');
    expect(html).toContain('Nope.');
  });

  it('keeps the tax field the width it asks for', () => {
    const html = renderToStaticMarkup(<SettingsScreen data={data()} />);
    // `w-[180px]` on its own loses to the kit's `w-full`: Tailwind emits
    // `.w-[180px]` before `.w-full`, so the field rendered full width while the
    // code said 180px.
    expect(html).toContain('w-[180px]!');
  });
});

describe('SettingsScreen, how guests verify', () => {
  it('offers the code as the default and names its risk honestly', () => {
    const html = renderToStaticMarkup(<SettingsScreen data={data()} />);
    expect(html).toContain('How guests verify they are at a table');
    expect(html).toContain('Six-digit code on the screen at the counter');
    expect(html).toContain('Safe default');
    // The two scan modes must never be sold as proof of presence.
    expect(html).toContain('This cannot claim the guest was in the room');
  });

  it('marks the scan-only mode as checked when the restaurant chose it', () => {
    const html = renderToStaticMarkup(
      <SettingsScreen data={data({ guestVerificationMode: 'scan' })} />,
    );
    expect(html).toContain('Scan only');
    const radios = [...html.matchAll(/<input[^>]*name="guestVerificationMode"[^>]*>/g)].map((m) => m[0]);
    const checked = radios.filter((tag) => tag.includes('checked'));
    expect(checked).toHaveLength(1);
    expect(checked[0]).toContain('value="scan"');
  });

  it('explains that one tap per table is not one tap per order', () => {
    const html = renderToStaticMarkup(<SettingsScreen data={data()} />);
    expect(html).toContain('One tap per table, not per order');
    expect(html.toLowerCase()).toContain('a photographed card can reach your board');
  });
});

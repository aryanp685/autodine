/**
 * Load the Settings screen: the restaurant's own details, its tax rate, and
 * the QR that opens its public menu.
 *
 * The restaurant comes from the caller's membership row, never from a slug or
 * a query string — see lib/db/staff.ts. Settings is the one screen where a
 * wrong restaurant would be edited rather than merely displayed, so this is
 * the last place to take an id from the browser.
 *
 * Returns null when Supabase is not configured, and the screen then renders
 * itself disabled with an honest note. It does NOT fall back to sample values:
 * a form pre-filled with a fictional restaurant's name, tax rate and address
 * is a form that can be saved over a real one.
 *
 * A configured-but-blocked caller gets `blocked` and must be shown a prompt,
 * never the form — same contract as lib/db/tables-screen.ts.
 */

import type { OutletOption } from '../outlets';
import type { OutletEntitlement } from '../access';
import { getStaffContextDetailed } from './staff';
import { loadGstSettings, NOT_READY, type GstSettingsData } from './gst-settings';
import { loadRestaurantPrinterState, type PrinterSummary } from './printers';
import { canEditSettings, publicMenuPath } from '../settings-input';
import { qrSvg, siteOrigin } from '../qr';
import { normalizeOperatingMode, type OperatingMode } from '../operating-mode';

export type SettingsRestaurant = {
  name: string;
  tagline: string;
  address: string;
  phone: string;
  gstin: string;
  fssaiNumber?: string;
  billFooterNote?: string;
  googleReviewUrl?: string | null;
  slug: string;
};

export type BillingDefaultsSettings = {
  serviceChargeBps: number;
  packagingChargePaise: number;
  deliveryChargePaise: number;
  roundOffEnabled: boolean;
};

export type RestaurantCouponSummary = {
  id: string;
  code: string;
  description: string;
  discountType: 'percent' | 'flat';
  discountValue: number;
  minOrderPaise: number;
  maxDiscountPaise: number | null;
  maxUses: number | null;
  usesCount: number;
  validFrom: string | null;
  validUntil: string | null;
  isActive: boolean;
};

export type SettingsScreenData = {
  role: string;
  /** Owner or manager. Decided here so the screen can disable what RLS would refuse. */
  canEdit: boolean;
  details: SettingsRestaurant;
  taxRateBps: number;
  billingDefaults?: BillingDefaultsSettings;
  coupons?: RestaurantCouponSummary[];
  /** Present when the coupon query failed; an unread list is never treated as empty. */
  couponsUnavailable?: string;

  /**
   * Migration 20261028000900. How a guest proves they are at a table.
   *
   * 'code' is the default and the only mode that requires an on-site secret.
   * The other two remove it, which is a decision the owner makes with the
   * trade-off written on the screen -- not something a deployment decides.
   */
  guestVerificationMode: 'code' | 'scan_confirm' | 'scan';
  /** Read-only: it decides what "today" means in Reports. See the screen. */
  timezone: string;
  /** Absolute when a request origin is known, otherwise the path. */
  publicMenuUrl: string;
  /** A real, scannable code for publicMenuUrl, or null if it could not be drawn. */
  publicMenuSvg: string | null;
  /**
   * How many of this restaurant's menus a guest can actually see. Zero means
   * the QR on this screen opens an empty page, which the screen has to say
   * out loud — a printed standee pointing at nothing is worse than no standee.
   */
  publishedMenus: number;
  totalMenus: number;
  /** Every outlet on this account, so Settings can list and add them. */
  outlets: OutletOption[];
  activeOutletId: string;
  /**
   * Migration 20261110001000 (Model C). How many outlets the ACCOUNT's plan
   * allows and how many it has. Null when the entitlement could not be read,
   * which the screen treats as "ask the server", never as "allowed".
   */
  outletEntitlement?: OutletEntitlement | null;
  /** GST configuration, or ready:false when the GST migration is not applied. */
  gst: GstSettingsData;
  printers?: PrinterSummary[];
  /** Present when the printer query failed; adding is disabled until the list can be read. */
  printersUnavailable?: string;
  /** Compatible operating path: Mode A (alongside POS) or Mode B (primary OS). */
  operatingMode?: OperatingMode;
  posIntegrationName?: string;
  posWebhookUrl?: string;
  posWebhookSecretConfigured?: boolean;
  /** Prevents saving blank values over a saved handoff when its read failed. */
  posIntegrationUnavailable?: string;
  blocked?: 'signed-out' | 'no-membership';
};

export async function getSettingsScreenData(): Promise<SettingsScreenData | null> {
  const staff = await getStaffContextDetailed();

  if (!staff.ok) {
    if (staff.reason === 'unconfigured') return null;
    return {
      role: '',
      canEdit: false,
      details: { name: '', tagline: '', address: '', phone: '', gstin: '', slug: '' },
      taxRateBps: 0,
      guestVerificationMode: 'code' as const,
      timezone: 'Asia/Kolkata',
      publicMenuUrl: '',
      publicMenuSvg: null,
      publishedMenus: 0,
      totalMenus: 0,
      outlets: [],
      activeOutletId: '',
      outletEntitlement: null,
      gst: NOT_READY,
      blocked: staff.reason,
    };
  }

  const { supabase, restaurantId, role, outlets } = staff.context;

  /**
   * guest_verification_mode exists only after migration 20261028000900, and a
   * select naming a column the database does not have fails as a whole (42703).
   * Settings is a screen an owner opens every day; it must not be taken down by
   * a deployment that shipped ahead of its migration. So the column is asked
   * for, and a missing-column answer retries without it -- with the mode
   * defaulting to 'code', which is what an unmigrated database enforces anyway.
   */
  const restaurantColumnsWithMode =
    'name, tagline, address, phone, gstin, fssai_number, bill_footer_note, google_review_url, slug, timezone, tax_rate_bps, guest_verification_mode, default_service_charge_bps, default_packaging_charge_paise, default_delivery_charge_paise, round_off_enabled, operating_mode, pos_integration_name';
  const restaurantColumns =
    'name, tagline, address, phone, gstin, fssai_number, bill_footer_note, google_review_url, slug, timezone, tax_rate_bps, guest_verification_mode, default_service_charge_bps, default_packaging_charge_paise, default_delivery_charge_paise, round_off_enabled';
  const restaurantColumnsPreV2 =
    'name, tagline, address, phone, gstin, slug, timezone, tax_rate_bps, guest_verification_mode';
  const restaurantColumnsLegacy =
    'name, tagline, address, phone, gstin, slug, timezone, tax_rate_bps';

  const zeroRestaurantResult = await supabase
    .from('restaurants')
    .select(restaurantColumnsWithMode)
    .eq('id', restaurantId)
    .maybeSingle();

  const firstRestaurantResult =
    zeroRestaurantResult.error?.code === '42703'
      ? await supabase
          .from('restaurants')
          .select(restaurantColumns)
          .eq('id', restaurantId)
          .maybeSingle()
      : zeroRestaurantResult;

  const secondRestaurantResult =
    firstRestaurantResult.error?.code === '42703'
      ? await supabase
          .from('restaurants')
          .select(restaurantColumnsPreV2)
          .eq('id', restaurantId)
          .maybeSingle()
      : firstRestaurantResult;

  const restaurantResult =
    secondRestaurantResult.error?.code === '42703'
      ? await supabase
          .from('restaurants')
          .select(restaurantColumnsLegacy)
          .eq('id', restaurantId)
          .maybeSingle()
      : secondRestaurantResult;

  const couponsQuery = Promise.resolve()
    .then(() =>
      supabase
        .from('restaurant_coupons')
        .select('id, code, description, discount_type, discount_value, min_order_paise, max_discount_paise, max_uses, uses_count, valid_from, valid_until, is_active')
        .eq('restaurant_id', restaurantId)
        .order('created_at', { ascending: false }),
    )
    .catch((error: unknown) => ({
      data: null,
      error: {
        code: null,
        message: error instanceof Error ? error.message : 'Unexpected coupon query failure',
      },
    }));

  const posIntegrationQuery = canEditSettings(role)
    ? Promise.resolve()
        .then(() =>
          supabase
            .from('restaurant_pos_integrations')
            .select('webhook_url, webhook_secret')
            .eq('restaurant_id', restaurantId)
            .maybeSingle(),
        )
        .catch((error: unknown) => ({
          data: null,
          error: {
            code: null,
            message: error instanceof Error ? error.message : 'Unexpected POS settings query failure',
          },
        }))
    : Promise.resolve({ data: null, error: null });

  const [menusResult, gst, couponsResult, printerState, posIntegrationResult] = await Promise.all([
    supabase.from('menus').select('id, is_published').eq('restaurant_id', restaurantId),
    loadGstSettings(supabase, restaurantId),
    couponsQuery,
    loadRestaurantPrinterState(supabase, restaurantId),
    posIntegrationQuery,
  ]);

  if (restaurantResult.error) {
    throw new Error(`Could not load settings: ${restaurantResult.error.message}`);
  }
  if (menusResult.error) {
    throw new Error(`Could not load menus: ${menusResult.error.message}`);
  }

  const couponReadError = couponsResult.error as { code?: string | null; message?: string } | null;
  const couponsUnavailable = couponReadError
    ? couponReadError.code === '42P01' || couponReadError.code === '42703' || couponReadError.code === 'PGRST205'
      ? 'Promo codes need a database update that has not been applied here yet. No promo codes are shown.'
      : 'The promo code list could not be loaded. Refresh Settings before adding or changing a code.'
    : undefined;
  if (couponReadError) console.error('[settings] promo code read failed', couponReadError.code ?? 'unknown');

  const posReadError = posIntegrationResult.error as { code?: string | null; message?: string } | null;
  const posIntegrationUnavailable = posReadError
    ? posReadError.code === '42P01' || posReadError.code === '42703' || posReadError.code === 'PGRST205'
      ? 'POS handoff settings need a database update that has not been applied. Nothing can be saved until this section can be read.'
      : 'POS handoff settings could not be loaded. Refresh Settings before changing this section.'
    : undefined;
  if (posReadError) console.error('[settings] POS handoff settings read failed', posReadError.code ?? 'unknown');

  const row = restaurantResult.data;
  if (!row) {
    // The membership points at a restaurant the caller cannot read. That is a
    // data problem, not a settings screen, and it must not render a form.
    return {
      role,
      canEdit: false,
      details: { name: '', tagline: '', address: '', phone: '', gstin: '', slug: '' },
      taxRateBps: 0,
      guestVerificationMode: 'code' as const,
      timezone: 'Asia/Kolkata',
      publicMenuUrl: '',
      publicMenuSvg: null,
      publishedMenus: 0,
      totalMenus: 0,
      outlets: [],
      activeOutletId: '',
      gst: NOT_READY,
      blocked: 'no-membership',
    };
  }

  const slug = String(row.slug ?? '');
  const origin = await siteOrigin();
  const path = publicMenuPath(slug);
  const publicMenuUrl = `${origin.replace(/\/+$/, '')}${path}`;
  const publicMenuSvg = slug ? await qrSvg(publicMenuUrl) : null;

  const menus = menusResult.data ?? [];
  type CouponRow = {
    id: string;
    code: string;
    description: string;
    discount_type: 'percent' | 'flat';
    discount_value: number;
    min_order_paise: number;
    max_discount_paise: number | null;
    max_uses: number | null;
    uses_count: number;
    valid_from: string | null;
    valid_until: string | null;
    is_active: boolean;
  };
  const couponRows = couponsUnavailable
    ? []
    : ((couponsResult as { data?: CouponRow[] | null }).data ?? []);
  const coupons: RestaurantCouponSummary[] = couponRows.map((c) => ({
    id: c.id,
    code: c.code,
    description: c.description,
    discountType: c.discount_type,
    discountValue: Number(c.discount_value ?? 0),
    minOrderPaise: Number(c.min_order_paise ?? 0),
    maxDiscountPaise: c.max_discount_paise == null ? null : Number(c.max_discount_paise),
    maxUses: c.max_uses == null ? null : Number(c.max_uses),
    usesCount: Number(c.uses_count ?? 0),
    validFrom: c.valid_from ?? null,
    validUntil: c.valid_until ?? null,
    isActive: c.is_active === true,
  }));

  return {
    role,
    canEdit: canEditSettings(role),
    details: {
      name: String(row.name ?? ''),
      tagline: String(row.tagline ?? ''),
      address: String(row.address ?? ''),
      phone: String(row.phone ?? ''),
      gstin: String(row.gstin ?? ''),
      fssaiNumber: String((row as { fssai_number?: string | null }).fssai_number ?? ''),
      billFooterNote: String((row as { bill_footer_note?: string | null }).bill_footer_note ?? ''),
      googleReviewUrl: String((row as { google_review_url?: string | null }).google_review_url ?? ''),
      slug,
    },
    billingDefaults: {
      serviceChargeBps: Number((row as { default_service_charge_bps?: number | null }).default_service_charge_bps ?? 0),
      packagingChargePaise: Number((row as { default_packaging_charge_paise?: number | null }).default_packaging_charge_paise ?? 0),
      deliveryChargePaise: Number((row as { default_delivery_charge_paise?: number | null }).default_delivery_charge_paise ?? 0),
      roundOffEnabled: (row as { round_off_enabled?: boolean | null }).round_off_enabled === true,
    },
    coupons,
    ...(couponsUnavailable ? { couponsUnavailable } : {}),

    // A database with no rate at all is read as 0, not as the sample 5% in
    // lib/pricing.ts. The sample is a layout number; charging it would be
    // inventing a tax nobody set.
    taxRateBps: Number(row.tax_rate_bps ?? 0),
    // Read through a cast because the same query has a legacy shape without
    // this column; see the retry above. Absent means 'code'.
    guestVerificationMode: (() => {
      const mode = (row as { guest_verification_mode?: string | null }).guest_verification_mode;
      return mode === 'scan_confirm' || mode === 'scan' ? mode : 'code';
    })(),
    timezone: String(row.timezone ?? 'Asia/Kolkata'),
    publicMenuUrl,
    publicMenuSvg,
    publishedMenus: menus.filter((menu) => menu.is_published === true).length,
    totalMenus: menus.length,
    outlets,
    activeOutletId: restaurantId,
    gst,
    printers: printerState.printers,
    ...(printerState.unavailable ? { printersUnavailable: printerState.unavailable } : {}),
    operatingMode: normalizeOperatingMode(
      (row as { operating_mode?: string | null }).operating_mode ?? staff.context.operatingMode,
    ),
    posIntegrationName: String(
      (row as { pos_integration_name?: string | null }).pos_integration_name ??
        staff.context.posIntegrationName ??
        '',
    ),
    posWebhookUrl: String(
      (posIntegrationResult as { data?: { webhook_url?: string | null } | null })?.data?.webhook_url ?? '',
    ),
    posWebhookSecretConfigured: Boolean(
      (posIntegrationResult as { data?: { webhook_secret?: string | null } | null })?.data
        ?.webhook_secret,
    ),
    ...(posIntegrationUnavailable ? { posIntegrationUnavailable } : {}),
    // The plan lives on the account, so this is the account's allowance and
    // the account's outlet count -- not this outlet's.
    outletEntitlement: staff.context.entitlement?.outlets ?? null,
  };
}

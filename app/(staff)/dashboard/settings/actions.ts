/**
 * Saving Settings.
 *
 * THE TWO THINGS THIS FILE IS CAREFUL ABOUT
 *
 * 1. The restaurant id is never read from the form. It comes from the caller's
 *    membership row (lib/db/staff.ts), so a forged payload cannot point at
 *    another restaurant. RLS would refuse that anyway, but relying on the
 *    policy to catch a mistake we can avoid is how a "just this once" service
 *    role ends up in a request path.
 *
 * 2. A write that changes nothing is reported as a failure, not a success.
 *    Until migration 00500 there was NO update policy on public.restaurants,
 *    so an UPDATE from the dashboard matched zero rows and returned no error:
 *    the screen would have said "Saved" over a row that never changed. Every
 *    update here therefore asks for the row back and treats an empty result as
 *    a refusal. `.update()` without `.select()` cannot tell those apart.
 *
 * ON ROLES
 *
 * Owner and manager may change ordinary details. The tax rate and the GSTIN
 * select the tax on every bill, so they are owner-only, enforced twice: here
 * (so a manager's Save is a readable refusal) and in the database by the
 * restaurants_billing_configuration_guard trigger (so a hand-made request is
 * refused too). A client-side check alone is a suggestion, and a server-side
 * check alone means a cashier taps Save and gets a Postgres error instead of
 * "ask your owner".
 *
 * ON THE TRIAL GATE
 *
 * These writes are deliberately NOT gated by restaurant_can_write(), which
 * refuses workspace writes once a trial has lapsed. An expired workspace must
 * still be able to correct its name, phone number and GSTIN — those are what
 * an invoice and a payment are addressed to. The gate belongs on the features
 * that consume the workspace, which is where it already is.
 */

'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getStaffContextDetailed } from '@/lib/db/staff';
import {
  canEditSettings,
  formatTaxPercent,
  parseBillingDefaults,
  parseTaxPercent,
  validateDetails,
} from '@/lib/settings-input';
import { validateOperatingModeInput } from '@/lib/operating-mode';

const SETTINGS_PATH = '/dashboard/settings';

/** Paths that show something this screen can change. */
const AFFECTED_PATHS = ['/dashboard/settings', '/dashboard', '/menu', '/menu/cart', '/menu/checkout'];

function fail(message: string): never {
  redirect(`${SETTINGS_PATH}?error=${encodeURIComponent(message)}`);
}

function done(message: string): never {
  redirect(`${SETTINGS_PATH}?notice=${encodeURIComponent(message)}`);
}

/**
 * Resolve the restaurant and prove the caller may write to it.
 *
 * Returns the context (supabase client included) or redirects with an error.
 */
async function requireEditor() {
  const staff = await getStaffContextDetailed();

  if (!staff.ok) {
    if (staff.reason === 'signed-out') fail('You need to be signed in to change settings.');
    if (staff.reason === 'no-membership') fail('This account is not a member of any restaurant yet.');
    fail('The database is not connected, so there is nothing to save to.');
  }

  if (!canEditSettings(staff.context.role)) {
    fail('Only the owner or a manager can change these settings. Ask them to make this change.');
  }

  return staff.context;
}

/**
 * A readable sentence for a write the database refused.
 *
 * Anything unrecognised is logged and replaced with one fixed line: a raw
 * Postgres message tells an owner nothing and leaks the schema to anyone who
 * can make the browser post the form.
 */
function writeFailure(context: string, error: { code?: string; message: string }): never {
  if (error.code === '23505') {
    fail('That web address is already used by another restaurant. Try a different one.');
  }
  if (error.code === '42501') {
    fail('The database refused this change for your account. Check your role; billing and tax settings are owner-only.');
  }
  if (error.code === '42703' || error.code === 'PGRST204') {
    // The column this screen writes does not exist yet: migration
    // 20261028000900 has not been applied to this database. Saying so is
    // better than "we could not save that", which reads like a bug in their
    // restaurant rather than a deployment step.
    fail(
      'This setting needs a database update that has not been applied to this deployment yet. Nothing was changed.',
    );
  }
  if (error.code === '23514') {
    fail('The database refused that value. Check the tax rate and try again.');
  }
  console.error(`[settings] ${context} failed`, error);
  fail('We could not save that. Nothing was changed — please try again.');
}

export async function saveDetailsAction(formData: FormData): Promise<void> {
  const { supabase, restaurantId, role } = await requireEditor();

  // Read the existing GSTIN before validating the form: that field is disabled
  // for managers in the UI and therefore absent from their normal POST. It is
  // never accepted from a manager as a billing-configuration change. The
  // database trigger restaurants_billing_configuration_guard is the backstop.
  const { data: current, error: readError } = await supabase
    .from('restaurants')
    .select('slug, gstin')
    .eq('id', restaurantId)
    .maybeSingle();

  if (readError) writeFailure('reading the current restaurant', readError);
  if (!current) fail('This account has no restaurant to save to.');

  const postedGstin = formData.get('gstin');
  if (
    role !== 'owner' &&
    typeof postedGstin === 'string' &&
    postedGstin.trim().toUpperCase() !== (current.gstin ?? '')
  ) {
    fail('Only the owner can change billing or tax configuration.');
  }

  const parsed = validateDetails({
    name: formData.get('name'),
    tagline: formData.get('tagline'),
    address: formData.get('address'),
    phone: formData.get('phone'),
    gstin: postedGstin ?? current.gstin ?? '',
    fssaiNumber: formData.get('fssaiNumber'),
    billFooterNote: formData.get('billFooterNote'),
    googleReviewUrl: formData.get('googleReviewUrl'),
    slug: formData.get('slug'),
  });

  if (!parsed.ok) fail(parsed.message);

  const slugChanged = parsed.value.slug !== current.slug;
  if (slugChanged && formData.get('slugConfirm') !== 'on') {
    fail(
      'Your public web address changed. Tick the box to confirm, because every existing link and printed standee with the old address stops working.'
    );
  }

  // The address is only as useful as it is unique. The database enforces it
  // too, but a constraint error is not an answer an owner can act on -- this
  // is the same refusal create_outlet gives, said in words. The unique index
  // remains the backstop for the race between this check and the write.
  if (slugChanged) {
    const { data: taken, error: takenError } = await supabase
      .from('restaurants')
      .select('id')
      .eq('slug', parsed.value.slug)
      .neq('id', restaurantId)
      .maybeSingle();
    if (takenError) writeFailure('checking the address', takenError);
    if (taken) fail('That address is already in use. Please pick another.');
  }

  const patch = {
    name: parsed.value.name,
    tagline: parsed.value.tagline,
    address: parsed.value.address,
    phone: parsed.value.phone,
    gstin: role === 'owner' ? parsed.value.gstin : current.gstin,
    fssai_number: parsed.value.fssaiNumber,
    bill_footer_note: parsed.value.billFooterNote,
    google_review_url: parsed.value.googleReviewUrl,
    ...(slugChanged ? { slug: parsed.value.slug } : {}),
  };

  let { data: saved, error } = await supabase
    .from('restaurants')
    .update(patch)
    .eq('id', restaurantId)
    .select('id');

  if (error?.code === '42703' || error?.code === 'PGRST204') {
    const legacyPatch = {
      name: parsed.value.name,
      tagline: parsed.value.tagline,
      address: parsed.value.address,
      phone: parsed.value.phone,
      gstin: role === 'owner' ? parsed.value.gstin : current.gstin,
      ...(slugChanged ? { slug: parsed.value.slug } : {}),
    };
    ({ data: saved, error } = await supabase
      .from('restaurants')
      .update(legacyPatch)
      .eq('id', restaurantId)
      .select('id'));
  }

  if (error) writeFailure('saving restaurant details', error);

  // Zero rows and no error is what a missing RLS policy looks like. Saying
  // "Saved" here is the exact lie this check exists to prevent.
  if (!saved || saved.length === 0) {
    fail('Nothing was saved. Your account can see this restaurant but is not allowed to change it.');
  }

  for (const path of AFFECTED_PATHS) revalidatePath(path);

  done(
    slugChanged
      ? `Saved. Your public address is now /menu?s=${parsed.value.slug} — links and printed cards with the old one no longer work.`
      : 'Saved. The menu page, bills and receipts now use these details.'
  );
}

/**
 * Which proof a guest has to give before ordering.
 *
 * THREE VALUES, ONE OF WHICH IS HONEST
 *
 *   code          the rotating six digits. An on-site secret; the only mode
 *                 where something about the physical room is actually checked.
 *   scan_confirm  a scan mints the table session, and the first order of a
 *                 sitting waits for one tap from staff. The tap is a human
 *                 assertion, not a cryptographic proof.
 *   scan          a scan mints the session and nothing is held. Fastest, and
 *                 the weakest: a photographed card can order from anywhere.
 *
 * The value is validated against that closed set here, and the database's own
 * CHECK constraint repeats the list, so a hand-crafted POST cannot store a
 * fourth word and cannot store an empty string.
 *
 * This is a per-restaurant decision the owner makes with the trade-off written
 * on the screen next to it. It is never inferred, and a deployment cannot flip
 * it for them.
 */
export async function saveGuestVerificationAction(formData: FormData): Promise<void> {
  const { supabase, restaurantId } = await requireEditor();

  const raw = String(formData.get('guestVerificationMode') ?? '').trim();
  if (raw !== 'code' && raw !== 'scan_confirm' && raw !== 'scan') {
    fail('That is not a verification mode this product offers.');
  }

  const { data: saved, error } = await supabase
    .from('restaurants')
    .update({ guest_verification_mode: raw })
    .eq('id', restaurantId)
    .select('id');

  if (error) writeFailure('switching guest verification', error);
  if (!saved || saved.length === 0) {
    fail('Nothing was saved. Your account can see this restaurant but is not allowed to change it.');
  }

  for (const path of AFFECTED_PATHS) revalidatePath(path);

  done(
    raw === 'code'
      ? 'Guests will enter the six digits from the screen at the counter. Nothing else has changed.'
      : raw === 'scan_confirm'
        ? 'Guests can order straight from a scan. The first order at each table waits for one tap on the kitchen board.'
        : 'Guests can order straight from a scan and nothing waits for staff. A photographed QR code can order at that table, and the screen says so.',
  );
}

export async function saveTaxAction(formData: FormData): Promise<void> {
  const { supabase, restaurantId, role } = await requireEditor();
  if (role !== 'owner') fail('Only the owner can change billing or tax configuration.');

  const parsed = parseTaxPercent(formData.get('taxRate'));
  if (!parsed.ok) fail(parsed.message);

  const { data: saved, error } = await supabase
    .from('restaurants')
    .update({ tax_rate_bps: parsed.bps })
    .eq('id', restaurantId)
    .select('id');

  if (error) writeFailure('saving the tax rate', error);
  if (!saved || saved.length === 0) {
    fail('Nothing was saved. Your account can see this restaurant but is not allowed to change it.');
  }

  for (const path of AFFECTED_PATHS) revalidatePath(path);

  done(
    parsed.bps === 0
      ? 'Tax set to 0%. Bills will now show no tax at all — set a rate here before you start billing.'
      : `Tax set to ${formatTaxPercent(parsed.bps)}%. New orders are billed at this rate; orders already placed keep the tax they were charged.`
  );
}

export async function saveBillingDefaultsAction(formData: FormData): Promise<void> {
  const { supabase, restaurantId, role } = await requireEditor();
  if (role !== 'owner') fail('Only the owner can change default bill charges or rounding.');

  const parsed = parseBillingDefaults({
    serviceChargePercent: formData.get('serviceChargePercent'),
    packagingChargeRupees: formData.get('packagingChargeRupees'),
    deliveryChargeRupees: formData.get('deliveryChargeRupees'),
    roundOffEnabled: formData.get('roundOffEnabled'),
  });
  if (!parsed.ok) fail(parsed.message);

  const { data: saved, error } = await supabase
    .from('restaurants')
    .update({
      default_service_charge_bps: parsed.value.serviceChargeBps,
      default_packaging_charge_paise: parsed.value.packagingChargePaise,
      default_delivery_charge_paise: parsed.value.deliveryChargePaise,
      round_off_enabled: parsed.value.roundOffEnabled,
    })
    .eq('id', restaurantId)
    .select('id');

  if (error) writeFailure('saving default bill charges', error);
  if (!saved || saved.length === 0) {
    fail('Nothing was saved. Your account can see this restaurant but is not allowed to change it.');
  }

  for (const path of AFFECTED_PATHS) revalidatePath(path);
  done('Saved default charges and rounding preferences for new counter bills.');
}

const COUPON_CODE_RE = /^[A-Z0-9_-]{3,24}$/;

export async function saveCouponAction(formData: FormData): Promise<void> {
  const { supabase, restaurantId } = await requireEditor();

  const code = String(formData.get('code') ?? '').trim().toUpperCase();
  if (!COUPON_CODE_RE.test(code)) {
    fail('Promo code must be 3 to 24 characters using letters, numbers, hyphens, or underscores.');
  }

  const discountType = String(formData.get('discountType') ?? 'percent') === 'flat' ? 'flat' : 'percent';
  const rawValue = Number(String(formData.get('discountValue') ?? '').trim());
  if (!Number.isFinite(rawValue) || rawValue <= 0) {
    fail('Enter a valid discount value greater than zero.');
  }
  const discountValue =
    discountType === 'percent' ? Math.round(rawValue * 100) : Math.round(rawValue * 100);
  if (discountType === 'percent' && discountValue > 10_000) {
    fail('Percentage discount cannot exceed 100%.');
  }

  const rawMin = String(formData.get('minOrderRupees') ?? '').trim();
  const minOrderRupees = rawMin === '' ? 0 : Number(rawMin);
  if (!Number.isFinite(minOrderRupees) || minOrderRupees < 0) {
    fail('Minimum order amount cannot be negative.');
  }

  const rawMaxDiscount = String(formData.get('maxDiscountRupees') ?? '').trim();
  let maxDiscountPaise: number | null = null;
  if (rawMaxDiscount !== '') {
    const parsedMax = Number(rawMaxDiscount);
    if (!Number.isFinite(parsedMax) || parsedMax <= 0) {
      fail('Maximum discount cap must be positive or left blank.');
    }
    maxDiscountPaise = Math.round(parsedMax * 100);
  }

  const rawMaxUses = String(formData.get('maxUses') ?? '').trim();
  let maxUses: number | null = null;
  if (rawMaxUses !== '') {
    const parsedUses = Number(rawMaxUses);
    if (!Number.isInteger(parsedUses) || parsedUses <= 0) {
      fail('Usage limit must be a whole number of at least 1, or left blank.');
    }
    maxUses = parsedUses;
  }

  const validUntilRaw = String(formData.get('validUntil') ?? '').trim();
  let validUntil: string | null = null;
  if (validUntilRaw) {
    // Parse before serialising: `toISOString()` throws on an invalid date, and
    // a thrown RangeError is a stack trace instead of the sentence below.
    const parsedUntil = new Date(`${validUntilRaw}T23:59:59+05:30`);
    if (Number.isNaN(parsedUntil.getTime())) {
      fail('Choose a valid expiry date or leave it blank.');
    }
    validUntil = parsedUntil.toISOString();
  }

  const description = String(formData.get('description') ?? '').trim().slice(0, 120);

  const { error } = await supabase.rpc('upsert_restaurant_coupon', {
    p_restaurant_id: restaurantId,
    p_code: code,
    p_discount_type: discountType,
    p_discount_value: discountValue,
    p_min_order_paise: Math.round(minOrderRupees * 100),
    p_max_discount_paise: maxDiscountPaise,
    p_max_uses: maxUses,
    p_valid_until: validUntil,
    p_description: description,
    p_is_active: true,
  });

  if (error) {
    redirect(`${SETTINGS_PATH}?error=${encodeURIComponent(error.message)}#settings-coupons`);
  }

  for (const path of AFFECTED_PATHS) revalidatePath(path);
  revalidatePath('/cashier');
  redirect(`${SETTINGS_PATH}?notice=${encodeURIComponent(`Promo code ${code} saved.`)}#settings-coupons`);
}

export async function toggleCouponAction(formData: FormData): Promise<void> {
  const { supabase } = await requireEditor();

  const couponId = String(formData.get('couponId') ?? '').trim();
  const nextActive = String(formData.get('isActive') ?? '') === 'true';
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(couponId)) {
    redirect(`${SETTINGS_PATH}?error=${encodeURIComponent('Promo code reference is invalid.')}#settings-coupons`);
  }

  const { error } = await supabase.rpc('toggle_restaurant_coupon', {
    p_coupon_id: couponId,
    p_is_active: nextActive,
  });

  if (error) {
    redirect(`${SETTINGS_PATH}?error=${encodeURIComponent(error.message)}#settings-coupons`);
  }

  for (const path of AFFECTED_PATHS) revalidatePath(path);
  revalidatePath('/cashier');
  redirect(
    `${SETTINGS_PATH}?notice=${encodeURIComponent(nextActive ? 'Promo code activated.' : 'Promo code paused.')}#settings-coupons`,
  );
}

export async function saveOperatingModeAction(formData: FormData): Promise<void> {
  const { supabase, restaurantId } = await requireEditor();

  const validation = validateOperatingModeInput({
    operatingMode: formData.get('operatingMode'),
    posIntegrationName: formData.get('posIntegrationName'),
    webhookUrl: formData.get('webhookUrl'),
    webhookSecret: formData.get('webhookSecret'),
  });

  if (!validation.ok) {
    redirect(`${SETTINGS_PATH}?error=${encodeURIComponent(validation.message)}#settings-operating-mode`);
  }

  const { operatingMode, posIntegrationName, webhookUrl, webhookSecret } = validation.value;

  const { error } = await supabase.rpc('save_restaurant_operating_mode', {
    p_restaurant_id: restaurantId,
    p_operating_mode: operatingMode,
    p_pos_integration_name: posIntegrationName,
    p_webhook_url: webhookUrl,
    p_webhook_secret: webhookSecret,
  });

  if (error) {
    redirect(`${SETTINGS_PATH}?error=${encodeURIComponent(error.message)}#settings-operating-mode`);
  }

  for (const path of AFFECTED_PATHS) revalidatePath(path);
  revalidatePath('/kitchen');
  revalidatePath('/dashboard/orders');
  revalidatePath('/cashier');
  revalidatePath('/dashboard/invoices');
  revalidatePath('/dashboard/reports');

  const label =
    operatingMode === 'mode_a'
      ? `Saved Mode A (alongside ${posIntegrationName || 'your existing POS'}).`
      : 'Saved Mode B (AutoDine as your primary operating system).';
  redirect(`${SETTINGS_PATH}?notice=${encodeURIComponent(label)}#settings-operating-mode`);
}


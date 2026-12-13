import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './database';

/** The restaurant's configured guest-verification workflow, or an honest unknown. */
export type GuestVerificationMode = 'code' | 'scan_confirm' | 'scan' | 'unknown';

/** Convert a database value to the closed set; absent or unexpected values stay unknown. */
export function parseGuestVerificationMode(value: unknown): GuestVerificationMode {
  return value === 'code' || value === 'scan_confirm' || value === 'scan' ? value : 'unknown';
}

/**
 * Read the saved guest flow for the active restaurant.
 *
 * Do not silently treat a failed read as `code`: the Tables screen and printed
 * QR cards give guests different instructions in each mode. This read is
 * membership-scoped by the caller's Supabase session and the restaurants RLS
 * policy; the id always comes from getStaffContextDetailed, never the browser.
 */
export async function getGuestVerificationMode(
  supabase: SupabaseClient<Database>,
  restaurantId: string,
): Promise<GuestVerificationMode> {
  const { data, error } = await supabase
    .from('restaurants')
    .select('guest_verification_mode')
    .eq('id', restaurantId)
    .maybeSingle();

  if (error) {
    console.error('[guest-verification-mode] could not read restaurant setting', error);
    return 'unknown';
  }

  return parseGuestVerificationMode(data?.guest_verification_mode);
}

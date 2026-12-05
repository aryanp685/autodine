/**
 * The one path that turns a brand-new Auth user into a working owner
 * workspace: profile, account, first outlet, its starter menu and the owner
 * membership, in the single transaction
 * `create_account_with_restaurant` already provides (Migration 20261110001000,
 * Model C).
 *
 * Both ways in use exactly this: the email signup form and Google signup.
 * Keeping it in one module is deliberate -- a second copy is how one of the
 * two quietly stops creating the account that owns the outlet, and the owner
 * ends up with a restaurant that has no trial and no way to add a second one.
 *
 * The caller owns the failure story: email signup rolls the whole Auth user
 * back, while Google signup must not delete an identity the owner just
 * authenticated with, so it keeps the user and says "try again".
 */

import { slugify, uniqueSlug } from '@/lib/slug';
import { getSupabaseAdmin } from '@/lib/supabase/admin';

export type OwnerWorkspaceInput = {
  userId: string;
  fullName: string;
  phone: string;
  restaurantName: string;
};

export type OwnerWorkspaceResult =
  | { ok: true; restaurantId: string | null }
  | { ok: false; error: unknown; restaurantId?: string };

export async function createOwnerWorkspace({
  userId,
  fullName,
  phone,
  restaurantName,
}: OwnerWorkspaceInput): Promise<OwnerWorkspaceResult> {
  const admin = getSupabaseAdmin();
  if (!admin) return { ok: false, error: new Error('admin client unavailable') };

  // The slug is what the guest menu lives at, so it must be free before the
  // transaction runs rather than 23505 after it.
  const slug = await uniqueSlug(slugify(restaurantName), async (candidate) => {
    const { data } = await admin.from('restaurants').select('id').eq('slug', candidate).maybeSingle();
    return Boolean(data);
  });

  let restaurantId: string | undefined;
  try {
    const { error: profileError } = await admin
      .from('profiles')
      .upsert({ id: userId, full_name: fullName, phone }, { onConflict: 'id' });
    if (profileError) throw profileError;

    const { data: created, error: createError } = await admin.rpc('create_account_with_restaurant', {
      p_name: restaurantName,
      p_slug: slug,
      p_timezone: 'Asia/Kolkata',
      p_owner: userId,
    });
    if (createError) throw createError;
    restaurantId = created ?? undefined;
  } catch (error) {
    return { ok: false, error, restaurantId };
  }

  return { ok: true, restaurantId: restaurantId ?? null };
}

/**
 * Table and QR management.
 *
 * Every action here is server-side and every write is gated by RLS: the
 * policies on dining_tables and qr_tokens are
 * `using (restaurant_id in (select current_restaurant_ids()))`, so even a
 * forged payload can only touch a restaurant the caller belongs to. The
 * restaurant id is NEVER taken from the form -- it is resolved from the
 * session's membership row. Taking it from the form would let any signed-in
 * owner pass someone else's id.
 *
 * QR codes used to be short-lived. They no longer are, and the reason is
 * mundane: nobody reprints five table cards every twelve hours. The card now
 * carries a permanent token, and what expires is the session a scan creates
 * from it. Rotation still exists -- it is how a leaked code is taken out of
 * service -- but it is something a person decides, not a clock running out.
 *
 * A table's code is created by a trigger on dining_tables (migration 0007),
 * not by this file. It used to be created here, which meant any path that
 * added a table without going through this action produced a table with no
 * code -- which is precisely the state four of the six tables were found in.
 *
 * Errors redirect with a message in the query string, matching the pattern in
 * app/auth/actions.ts: these are called by <form action> in Server Components
 * and there is no client state to hold an error in.
 */

'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getStaffContextDetailed } from '@/lib/db/staff';
import { buildTableLabels } from '@/lib/table-label';

const TABLES_PATH = '/dashboard/tables';

function fail(message: string): never {
  redirect(`${TABLES_PATH}?error=${encodeURIComponent(message)}`);
}

/**
 * Resolve the restaurant the signed-in user belongs to.
 * Returns null when unconfigured, signed out, or not a member of anything.
 */
async function currentRestaurant() {
  // One resolver, cookie included: with several outlets on one account an
  // `.limit(1)` here would write into the lowest restaurant id while the
  // screen was showing another -- a silent write into the wrong tenant.
  const staff = await getStaffContextDetailed();
  if (!staff.ok) return null;

  return { supabase: staff.context.supabase, restaurantId: staff.context.restaurantId };
}

export async function addTableAction(formData: FormData): Promise<void> {
  const ctx = await currentRestaurant();
  if (!ctx) fail('You need to be signed in to manage tables.');

  const seats = Number(formData.get('seats') ?? 4);
  if (!Number.isInteger(seats) || seats < 1 || seats > 50) {
    fail('Seats must be a whole number between 1 and 50.');
  }

  /* How many tables at once. Owners with a new terrace add eight in one go,
     not eight trips through the form; the cap only keeps a stray "1000" from
     turning one click into a thousand rows. */
  const count = Number(formData.get('count') ?? 1);
  if (!Number.isInteger(count) || count < 1 || count > 50) {
    fail('How many tables must be a whole number between 1 and 50.');
  }

  /* Optional. Blank means the T-series, which is what most owners want; a name
     means "Patio 1, Patio 2, …". Trimmed and length-capped so a pasted
     paragraph cannot become a table card nobody can read. */
  const custom = String(formData.get('name') ?? '').trim();
  if (custom.length > 32) fail('A table name can be up to 32 characters.');

  const { data: existing, error: readError } = await ctx.supabase
    .from('dining_tables')
    .select('label')
    .eq('restaurant_id', ctx.restaurantId);

  if (readError) fail(`Could not read tables: ${readError.message}`);

  const labels = buildTableLabels(
    (existing ?? []).map((row) => row.label as string),
    count,
    custom || undefined,
  );

  // One insert for the whole batch: either every table is added or none is.
  // A loop of single inserts could stop halfway and leave the owner unsure
  // which of their new tables exist.
  const { error } = await ctx.supabase
    .from('dining_tables')
    .insert(labels.map((label) => ({ restaurant_id: ctx.restaurantId, label, seats })));

  if (error) {
    /* A duplicate label (unique index 20261203000100) means another add wrote
       the same numbers between our read and our insert — a double submit or a
       second tab. Read the floor again and retry once with fresh labels,
       instead of telling the owner "duplicate key value". */
    if (error.code === '23505') {
      const { data: fresh } = await ctx.supabase
        .from('dining_tables')
        .select('label')
        .eq('restaurant_id', ctx.restaurantId);
      const retryLabels = buildTableLabels(
        (fresh ?? []).map((row) => row.label as string),
        count,
        custom || undefined,
      );
      const retry = await ctx.supabase
        .from('dining_tables')
        .insert(retryLabels.map((label) => ({ restaurant_id: ctx.restaurantId, label, seats })));
      if (retry.error) {
        fail(`Could not add ${count === 1 ? 'table' : 'tables'}: ${retry.error.message}`);
      }
      revalidatePath(TABLES_PATH);
      const retryWhat =
        count === 1
          ? `${retryLabels[0]} added with a new QR code.`
          : `${count} tables added (${retryLabels[0]} to ${retryLabels[retryLabels.length - 1]}), each with its own QR code.`;
      redirect(`${TABLES_PATH}?notice=${encodeURIComponent(retryWhat)}`);
    }
    fail(`Could not add ${count === 1 ? 'table' : 'tables'}: ${error.message}`);
  }

  revalidatePath(TABLES_PATH);
  const what =
    count === 1
      ? `${labels[0]} added with a new QR code.`
      : `${count} tables added (${labels[0]} to ${labels[labels.length - 1]}), each with its own QR code.`;
  redirect(`${TABLES_PATH}?notice=${encodeURIComponent(what)}`);
}

/**
 * Switch a table on or off.
 *
 * ENABLING A TABLE WITH NO CODE CREATES ONE FIRST.
 *
 * This is the fix for a reported bug: "I pressed Enable and the table's QR
 * still is not enabled." The write was working -- is_active went true -- but
 * the table had no live code (its last one had been retired), so the card had
 * nothing to scan and the screen called that state "Revoked". The owner was
 * left with a table switched on, showing a QR-shaped pattern that decoded to
 * nothing, and no code that could ever be printed.
 *
 * A switched-on table nobody can scan is not a success, so enabling now
 * finishes the job: if there is no live code, one is issued first, through the
 * same SECURITY DEFINER function the Regenerate button uses (which checks
 * membership itself -- nothing about the restaurant is taken from the form).
 *
 * The order matters. Code first, then is_active: if the second write fails the
 * table has a code and is still off, which is safe. The reverse would leave an
 * enabled table with nothing to scan.
 */
export async function setTableActiveAction(formData: FormData): Promise<void> {
  const ctx = await currentRestaurant();
  if (!ctx) fail('You need to be signed in to manage tables.');

  const tableId = String(formData.get('tableId') ?? '').trim();
  const activeValue = formData.get('active');
  if (!tableId) fail('Missing table.');
  if (activeValue !== 'true' && activeValue !== 'false') {
    fail('The table state was missing or invalid. Refresh and try again.');
  }
  const makeActive = activeValue === 'true';

  let issuedCode = false;

  if (makeActive) {
    const { data: liveCodes } = await ctx.supabase
      .from('table_qr_codes')
      .select('id')
      .eq('table_id', tableId)
      .eq('restaurant_id', ctx.restaurantId)
      .is('revoked_at', null)
      .limit(1);

    if (!liveCodes || liveCodes.length === 0) {
      const { error: codeError } = await ctx.supabase.rpc('rotate_table_qr_code', {
        p_table_id: tableId,
      });
      // Not fatal for the disable path -- we are not in it -- but a table
      // switched on without a code is the bug we are fixing, so it is.
      if (codeError) fail(`Could not create a code for this table: ${codeError.message}`);
      issuedCode = true;
    }
  }

  const { data: updated, error } = await ctx.supabase
    .from('dining_tables')
    .update({ is_active: makeActive })
    .eq('id', tableId)
    .eq('restaurant_id', ctx.restaurantId)
    .select('id');

  if (error) fail(`Could not update table: ${error.message}`);
  if (!updated || updated.length === 0) {
    fail('That table is no longer on this floor. Refresh and try again.');
  }

  revalidatePath(TABLES_PATH);

  const message = !makeActive
    ? 'Table disabled. It can no longer take orders.'
    : issuedCode
      ? 'Table enabled with a new QR code. Print that card before service.'
      : 'Table enabled.';

  redirect(`${TABLES_PATH}?notice=${encodeURIComponent(message)}`);
}

export async function rotateQrAction(formData: FormData): Promise<void> {
  const ctx = await currentRestaurant();
  if (!ctx) fail('You need to be signed in to manage tables.');

  const tableId = String(formData.get('tableId') ?? '').trim();
  if (!tableId) fail('Missing table.');

  // One call, not two writes. Revoke-then-insert split across the network can
  // fail between the two and leave the table with no code at all. The
  // function holds both, checks membership itself, and revokes any live
  // session created from the old code.
  const { error } = await ctx.supabase.rpc('rotate_table_qr_code', { p_table_id: tableId });

  if (error) fail(`Could not issue a new code: ${error.message}`);

  revalidatePath(TABLES_PATH);
  redirect(
    `${TABLES_PATH}?notice=${encodeURIComponent(
      'New code issued. The old one stops working now -- reprint the card before service.'
    )}`
  );
}

/**
 * Replace the six digits showing inside the restaurant.
 *
 * The code rolls on its own every ten minutes; this is for the case where it
 * leaked before the window ended -- somebody read it out over the phone, or a
 * guest photographed the screen. Rotating makes the code from that moment
 * wrong, without touching any table's card and without ending the session of
 * anyone who already verified: they proved presence at the time, and their
 * hour stands.
 *
 * Owner and manager only, enforced inside the function rather than here --
 * auth.uid() is the only thing that can name the caller, and a check in this
 * file would be a check the browser could skip by calling the RPC directly.
 */
export async function rotateVerificationCodeAction(): Promise<void> {
  const ctx = await currentRestaurant();
  if (!ctx) fail('You need to be signed in to change the on-site code.');

  const { error } = await ctx.supabase.rpc('rotate_verification_code', {
    p_restaurant_id: ctx.restaurantId,
  });

  if (error) fail(`Could not change the code: ${error.message}`);

  // The old code is dead the moment this returns, so the screen must not keep
  // showing it from a cached render.
  revalidatePath(TABLES_PATH);
  redirect(
    `${TABLES_PATH}?notice=${encodeURIComponent(
      'New code showing. Tell guests the digits on screen now — the old ones no longer work.'
    )}`
  );
}

export async function revokeQrAction(formData: FormData): Promise<void> {
  const ctx = await currentRestaurant();
  if (!ctx) fail('You need to be signed in to manage tables.');

  const tableId = String(formData.get('tableId') ?? '').trim();
  if (!tableId) fail('Missing table.');

  const { error } = await ctx.supabase.rpc('retire_table_qr_code', { p_table_id: tableId });

  if (error) fail(`Could not revoke the code: ${error.message}`);

  revalidatePath(TABLES_PATH);
  redirect(
    `${TABLES_PATH}?notice=${encodeURIComponent(
      'Code revoked. Print a new card before this table can take orders.'
    )}`
  );
}

export async function restoreQrAction(formData: FormData): Promise<void> {
  const ctx = await currentRestaurant();
  if (!ctx) fail('You need to be signed in to manage tables.');

  const tableId = String(formData.get('tableId') ?? '').trim();
  if (!tableId) fail('Missing table.');

  const { error } = await ctx.supabase.rpc('restore_table_qr_code', { p_table_id: tableId });
  if (error) fail(`Could not restore the code: ${error.message}`);

  revalidatePath(TABLES_PATH);
  redirect(`${TABLES_PATH}?notice=${encodeURIComponent('Previous code restored. Reprint the card if you had discarded it.')}`);
}

export async function deleteTableAction(formData: FormData): Promise<void> {
  const ctx = await currentRestaurant();
  if (!ctx) fail('You need to be signed in to manage tables.');

  const tableId = String(formData.get('tableId') ?? '').trim();
  if (!tableId) fail('Missing table.');

  const { data, error } = await ctx.supabase.rpc('delete_table_safe', { p_table_id: tableId });
  if (error) fail(`Could not delete table: ${error.message}`);

  revalidatePath(TABLES_PATH);
  const msg = data === 'archived'
    ? 'Table archived and disabled — history or an active guest session required keeping its record. The old QR was revoked; create a new one before re-enabling it.'
    : 'Table deleted.';
  redirect(`${TABLES_PATH}?notice=${encodeURIComponent(msg)}`);
}

/**
 * Move a table one place earlier or later in the owner's running order.
 *
 * The whole order is sent to one RPC rather than the two rows being swapped
 * here: the RPC checks that every id on the list belongs to this floor and
 * writes positions 1..n in one statement, so two owners rearranging at once
 * cannot interleave into a duplicate position.
 */
export async function moveTableAction(formData: FormData): Promise<void> {
  const ctx = await currentRestaurant();
  if (!ctx) fail('You need to be signed in to manage tables.');

  const tableId = String(formData.get('tableId') ?? '').trim();
  const direction = String(formData.get('direction') ?? '').trim();
  if (!tableId) fail('Missing table.');
  if (direction !== 'up' && direction !== 'down') fail('Missing which way to move the table.');

  const { data: rows, error: readError } = await ctx.supabase
    .from('dining_tables')
    .select('id, sort_order, label')
    .eq('restaurant_id', ctx.restaurantId)
    .order('sort_order', { ascending: true })
    .order('label', { ascending: true });

  /* The running order needs migration 20261203000000. On a database that has
     not had it applied, both the column and the function are missing; say so
     in words instead of showing a PostgREST error to a restaurant owner. */
  const missingOrder = (code?: string, message = '') =>
    code === '42703' || code === 'PGRST202' || code === 'PGRST204' || /sort_order|reorder_dining_tables/i.test(message);

  if (readError) {
    if (missingOrder(readError.code, readError.message)) {
      fail('Floor ordering needs the latest database update. Everything else still works.');
    }
    fail(`Could not read the floor: ${readError.message}`);
  }

  const ids = (rows ?? []).map((row) => row.id as string);
  const at = ids.indexOf(tableId);
  if (at === -1) fail('That table is not on this floor.');

  const to = direction === 'up' ? at - 1 : at + 1;
  if (to < 0 || to >= ids.length) {
    revalidatePath(TABLES_PATH);
    redirect(`${TABLES_PATH}?notice=${encodeURIComponent('That table is already at the end of the floor.')}`);
  }

  [ids[at], ids[to]] = [ids[to], ids[at]];

  const { error } = await ctx.supabase.rpc('reorder_dining_tables', {
    p_restaurant_id: ctx.restaurantId,
    p_table_ids: ids,
  });
  if (error) {
    if (missingOrder(error.code, error.message)) {
      fail('Floor ordering needs the latest database update. Everything else still works.');
    }
    fail(`Could not reorder the floor: ${error.message}`);
  }

  revalidatePath(TABLES_PATH);
  redirect(`${TABLES_PATH}?notice=${encodeURIComponent('Floor order saved.')}`);
}

/**
 * Remove every table in one go.
 *
 * It is deliberately slow to reach for: the button is behind a panel that asks
 * the owner to type how many tables there are, and the action compares that
 * number with the floor it just read — a fixed word is something a person
 * types without reading, a number that changes with the floor is not. The
 * check runs on the server because a form can be posted without the panel.
 *
 * Each table still goes through delete_table_safe, which archives instead of
 * deleting when it has order or waiter-call history, or an active guest
 * session. A bulk path that hard-deleted would either fail on a referenced row
 * or silently drop operational history, and neither is something an owner can
 * undo.
 */
export async function removeAllTablesAction(formData: FormData): Promise<void> {
  const ctx = await currentRestaurant();
  if (!ctx) fail('You need to be signed in to manage tables.');

  const { data: rows, error: readError } = await ctx.supabase
    .from('dining_tables')
    .select('id')
    .eq('restaurant_id', ctx.restaurantId);

  if (readError) fail(`Could not read the floor: ${readError.message}`);
  if (!rows || rows.length === 0) {
    revalidatePath(TABLES_PATH);
    redirect(`${TABLES_PATH}?notice=${encodeURIComponent('There are no tables to remove.')}`);
  }

  // The phrase is the current count, so it cannot be typed from memory and it
  // is wrong the moment somebody added a table in another tab.
  const confirm = String(formData.get('confirm') ?? '').trim();
  if (confirm !== String(rows.length)) {
    fail(`Type how many tables there are (${rows.length}) to confirm.`);
  }

  let deleted = 0;
  let archived = 0;
  for (const row of rows) {
    const { data, error } = await ctx.supabase.rpc('delete_table_safe', {
      p_table_id: row.id as string,
    });
    if (error) {
      fail(
        `Removed ${deleted + archived} of ${rows.length} tables, then stopped: ${error.message}`,
      );
    }
    if (data === 'archived') archived += 1;
    else deleted += 1;
  }

  revalidatePath(TABLES_PATH);
  const parts = [];
  if (deleted > 0) parts.push(`${deleted} deleted`);
  if (archived > 0) parts.push(`${archived} archived (table history kept; old QRs revoked)`);
  redirect(
    `${TABLES_PATH}?notice=${encodeURIComponent(`All ${rows.length} tables removed — ${parts.join(', ')}.`)}`,
  );
}

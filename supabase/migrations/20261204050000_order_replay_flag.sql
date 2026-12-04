-- An exact replay flag on guest order submission
-- ---------------------------------------------------------------------------
-- WHY
--
-- `place_public_order_attempt` already returns the existing order's code when a
-- guest token replays, which is correct: the guest must never get a second
-- order from one tap. But the answer was indistinguishable from a fresh
-- placement — `{code, error: null}` both ways — so the server could not count a
-- retry storm, and the application had to compare cookies to guess. That guess
-- misses the tight double-tap entirely, which is exactly the case worth seeing.
--
-- WHAT CHANGES
--
-- One extra key in the same jsonb object: `replayed`, true only on the path that
-- found an existing order for the token. Both the fresh and the replayed answer
-- keep `code` and `error` exactly as they were, so every existing caller decodes
-- the same value it did before and nothing breaks if it ignores the new key.
--
-- Everything else in the function is carried over byte for byte: the session
-- check, the advisory lock, the idempotency read, the exception envelope and the
-- deliberate absence of any budget. Order submission stays unthrottled.

create or replace function public.place_public_order_attempt(
  p_slug text,
  p_lines jsonb,
  p_note text default null,
  p_session_token text default null,
  p_guest_token uuid default null,
  p_ip_hash text default null
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_restaurant uuid;
  v_code text;
  v_error text;
  v_state text;
  v_hint text;
begin
  -- The admission check that survives: the session must belong to the
  -- restaurant on the slug, which is what the QR code proved.
  select s.restaurant_id into v_restaurant
    from public.current_table_session(p_session_token) s
   where s.restaurant_slug = btrim(coalesce(p_slug, ''));

  if v_restaurant is null then
    return jsonb_build_object(
      'code', null,
      'error', jsonb_build_object(
        'code', 'P0001',
        'message', 'Scan your table QR code again before ordering.',
        'hint', null
      ),
      'replayed', false
    );
  end if;

  -- Idempotency: a replayed guest token returns the order that already exists
  -- and places nothing. `replayed` marks that path so a retry storm is visible.
  if p_guest_token is not null then
    perform pg_advisory_xact_lock(hashtext('guest:' || p_guest_token::text));
    select o.code into v_code
      from public.orders o
     where o.restaurant_id = v_restaurant
       and o.guest_token = p_guest_token
     limit 1;
    if v_code is not null then
      return jsonb_build_object('code', v_code, 'error', null, 'replayed', true);
    end if;
  end if;

  begin
    v_code := public.place_public_order(p_slug, p_lines, p_note, p_session_token, p_guest_token, p_ip_hash);
    return jsonb_build_object('code', v_code, 'error', null, 'replayed', false);
  exception when others then
    get stacked diagnostics v_error = MESSAGE_TEXT, v_state = RETURNED_SQLSTATE, v_hint = PG_EXCEPTION_HINT;
    return jsonb_build_object(
      'code', null,
      'error', jsonb_build_object('code', v_state, 'message', v_error, 'hint', v_hint),
      'replayed', false
    );
  end;
end;
$$;

comment on function public.place_public_order_attempt(text, jsonb, text, text, uuid, text) is
  'Guest order submission. Validates the sitting, replays a known guest token, and returns {code,error,replayed}. Deliberately unthrottled: a legitimate guest order is never refused for counting.';

-- The privilege contract of 20261110000400 is unchanged: guests may only reach
-- ordering through the versioned attempt wrapper.
revoke all on function public.place_public_order(text, jsonb, text, text, uuid, text) from public, anon, authenticated;
revoke all on function public.place_public_order_attempt(text, jsonb, text, text, uuid, text) from public, anon, authenticated;
grant execute on function public.place_public_order_attempt(text, jsonb, text, text, uuid, text) to anon, authenticated;
grant execute on function public.place_public_order(text, jsonb, text, text, uuid, text) to service_role;
grant execute on function public.place_public_order_attempt(text, jsonb, text, text, uuid, text) to service_role;

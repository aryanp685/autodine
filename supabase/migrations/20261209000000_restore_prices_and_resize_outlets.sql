-- Restore approved prices and resize the outlet allowances.
--
-- TWO CHANGES, ONE DECISION (owner, 2026-12-09)
--
--   1. Starter returns to its approved Rs 999 / month, ending the temporary
--      1-rupee live-payment test price from 20261128120000. Professional
--      stays 1,999 and Business stays 3,699. This migration is now the
--      authority for plan_price_paise(); lib/plans.test.ts reads THIS file,
--      and lib/plans.ts carries the same three numbers.
--
--   2. The outlet allowances change: Starter 1 (unchanged), Professional
--      5 -> 2, Business unlimited -> 4, and the trial has a separate
--      four-outlet allowance. account_outlet_limit() is re-declared in full; nothing
--      else about Model C changes.
--
-- The feature matrix is NOT re-declared: plan_features() as written by
-- 20261126200000 (trial has Professional features, support Business-only) is unchanged,
-- and lib/plans.test.ts keeps reading it from there.

-- ---------------------------------------------------------------------------
-- 1. The catalog: Starter back to 999, the test price retired.
-- ---------------------------------------------------------------------------
create or replace function public.plan_price_paise(p_plan text)
returns bigint
language sql
immutable
security invoker
set search_path = public, pg_temp
as $$
  select case p_plan
           -- Rupees times a hundred. The number written here is the one on the
           -- pricing page, so the two can be read against each other instead
           -- of one being a conversion nobody checks.
           when 'starter'      then (999 * 100)::bigint
           when 'professional' then (1999 * 100)::bigint
           when 'business'     then (3699 * 100)::bigint
           else null
         end;
$$;

comment on function public.plan_price_paise(text) is
  'The approved monthly price of a plan, in paise (999 / 1999 / 3699). Null for a plan that is not for sale (trial), so an unknown or unpaid plan cannot be priced at zero by accident.';

-- ---------------------------------------------------------------------------
-- 2. Outlets per plan: 1 / 2 / 4, trial 4.
-- ---------------------------------------------------------------------------
create or replace function public.account_outlet_limit(p_plan text)
returns integer
language sql
immutable
set search_path = public, pg_temp
as $$
  select case coalesce(p_plan, 'trial')
    when 'starter'      then 1
    when 'professional' then 2
    when 'business'     then 4
    -- Trial has the Professional feature set but its own four-outlet limit;
    -- "add outlet" stays a bounded stop rather than a free workspace mint.
    else 4
  end;
$$;

comment on function public.account_outlet_limit(text) is
  'Outlets one account may own, per plan: Starter 1, Professional 2, Business 4, trial 4. Re-declared in full by 20261209000000; lib/plans.ts mirrors it and its test parses this file.';

-- PaliaEats: let a customer cancel their own order before the kitchen starts (BUG-009).
-- Run once in Supabase Dashboard -> SQL Editor, after 0020_fcm_tokens.sql.
-- Independent of 0021_referrals_and_loyalty.sql: this does not touch anything it adds,
-- and can be applied before, after, or without it.
--
-- Today the Help FAQ and the Cancellations & Refunds page both promise that cancelling
-- before cooking starts is free and instant, but the only UPDATE policy on orders is
-- admin-only ("orders: admin update", 0002_rls_policies.sql) — a customer has no way to
-- actually cancel their own order anywhere in the app.
--
-- Mirrors place_order's shape (0011_place_order_core.sql): a narrow SECURITY DEFINER
-- function, rather than a new RLS policy on orders, so this doesn't have to reason about
-- interactions with the existing admin-only policy. The orders_guard_update trigger
-- (0008_order_foundation.sql) still independently re-checks that pending/accepted ->
-- cancelled is a legal transition.

create or replace function public.cancel_order(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_status public.order_status;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  select status into v_status
  from public.orders
  where id = p_order_id and customer_id = v_uid
  for update;

  if not found then
    raise exception 'not_found';
  end if;

  if v_status not in ('pending', 'accepted') then
    raise exception 'too_late';
  end if;

  update public.orders
  set status = 'cancelled', cancelled_by = 'customer'
  where id = p_order_id;
end;
$$;

revoke all on function public.cancel_order(uuid) from public, anon;
grant execute on function public.cancel_order(uuid) to authenticated;

-- PaliaEats: self-test for cancel_order() (BUG-009, migration 0022).
-- Safe to run any time in the SQL Editor. Uses temporary users/orders and ALWAYS rolls
-- back. Expected final message:
--   "ALL CANCEL_ORDER CHECKS PASSED (everything rolled back on purpose)"

do $$
declare
  cust_id  uuid := gen_random_uuid();
  other_id uuid := gen_random_uuid();
  rest_id  uuid;
  pending_id uuid;
  preparing_id uuid;
  other_order_id uuid;
  n int;
begin
  select id into rest_id from public.restaurants where slug = 'brown-pizza';
  if rest_id is null then raise exception 'SETUP: sample data missing (need brown-pizza)'; end if;

  insert into auth.users (id) values (cust_id), (other_id);
  insert into public.orders
    (customer_id, restaurant_id, subtotal, delivery_fee, total, customer_name, customer_phone, delivery_address)
    values (cust_id, rest_id, 100, 30, 130, 'Cust', '1', '{}')
    returning id into pending_id;
  insert into public.orders
    (customer_id, restaurant_id, subtotal, delivery_fee, total, customer_name, customer_phone, delivery_address)
    values (cust_id, rest_id, 100, 30, 130, 'Cust', '1', '{}')
    returning id into preparing_id;
  update public.orders set status = 'preparing' where id = preparing_id;
  insert into public.orders
    (customer_id, restaurant_id, subtotal, delivery_fee, total, customer_name, customer_phone, delivery_address)
    values (other_id, rest_id, 100, 30, 130, 'Other', '2', '{}')
    returning id into other_order_id;

  -- ============ 1. Not logged in ============
  set local role anon;
  begin
    perform public.cancel_order(pending_id);
    raise exception 'FAIL: visitor could call cancel_order';
  exception when others then
    if sqlerrm <> 'not_authenticated' then raise exception 'FAIL: expected not_authenticated, got: %', sqlerrm; end if;
  end;
  reset role;

  -- ============ 2. Someone else's order ============
  perform set_config('request.jwt.claims', json_build_object('sub', cust_id, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.cancel_order(other_order_id);
    raise exception 'FAIL: cancelled someone elses order';
  exception when others then
    if sqlerrm <> 'not_found' then raise exception 'FAIL: expected not_found, got: %', sqlerrm; end if;
  end;

  -- ============ 3. An order already being prepared: too late ============
  begin
    perform public.cancel_order(preparing_id);
    raise exception 'FAIL: cancelled an order already being prepared';
  exception when others then
    if sqlerrm <> 'too_late' then raise exception 'FAIL: expected too_late, got: %', sqlerrm; end if;
  end;
  select count(*) into n from public.orders where id = preparing_id and status = 'preparing';
  if n <> 1 then raise exception 'FAIL: the preparing order was changed by a failed cancel attempt'; end if;

  -- ============ 4. Happy path: cancel own pending order ============
  perform public.cancel_order(pending_id);
  select count(*) into n from public.orders
    where id = pending_id and status = 'cancelled' and cancelled_by = 'customer';
  if n <> 1 then raise exception 'FAIL: pending order was not cancelled correctly'; end if;

  -- ============ 5. Cancelling it again: too late (no un-cancel either) ============
  begin
    perform public.cancel_order(pending_id);
    raise exception 'FAIL: cancelled an already-cancelled order a second time';
  exception when others then
    if sqlerrm <> 'too_late' then raise exception 'FAIL: expected too_late on re-cancel, got: %', sqlerrm; end if;
  end;
  reset role;

  -- ============ 6. The other customer cannot touch the first customer's order either ============
  perform set_config('request.jwt.claims', json_build_object('sub', other_id, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.cancel_order(preparing_id);
    raise exception 'FAIL: other customer cancelled someone elses order';
  exception when others then
    if sqlerrm <> 'not_found' then raise exception 'FAIL: expected not_found for other customer, got: %', sqlerrm; end if;
  end;
  reset role;

  raise exception 'ALL CANCEL_ORDER CHECKS PASSED (everything rolled back on purpose)';
end $$;

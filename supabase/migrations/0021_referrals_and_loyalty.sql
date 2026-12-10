-- PaliaEats Phase 2: referrals and a restaurant-optional loyalty nudge
-- Run once in Supabase Dashboard -> SQL Editor, after 0020_fcm_tokens.sql.
--
-- Referrals: everyone gets a short code. When someone they referred completes their FIRST
-- delivered order, the referrer gets credit_balance +50 and the new customer +40 (20% less).
-- Credit is spent as a discount on a later order (place_order learns p_apply_credit). All of
-- this is enforced in the database -- referred_by, credit_balance etc. are never grantable to
-- a customer directly; they can only move through redeem_referral_code() and the trigger below.
--
-- Loyalty: a restaurant may turn on "N orders -> a reward" for its own customers. Counting is
-- automatic (my_loyalty_progress / list_loyalty_progress); honouring the reward stays a human
-- decision by the restaurant (loyalty_redemptions), since the reward is often "free item", not
-- a fixed amount this database can apply on its own.

-- =========================================================
-- Referrals: columns
-- =========================================================
alter table public.profiles
  add column if not exists referral_code text unique,
  add column if not exists referred_by uuid references public.profiles (id),
  add column if not exists referral_reward_granted_at timestamptz,
  add column if not exists credit_balance numeric(10, 2) not null default 0 check (credit_balance >= 0);

create function public.generate_referral_code()
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_code text;
begin
  loop
    v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
    exit when not exists (select 1 from public.profiles where referral_code = v_code);
  end loop;
  return v_code;
end;
$$;

-- Same as before, plus: every new profile gets a referral code.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, referral_code)
  values (
    new.id,
    coalesce(
      new.raw_user_meta_data ->> 'full_name',
      new.raw_user_meta_data ->> 'name'
    ),
    public.generate_referral_code()
  );
  return new;
end;
$$;

-- Backfill codes for everyone who signed up before this migration.
update public.profiles set referral_code = public.generate_referral_code() where referral_code is null;

-- The new customer calls this once, right after their first login, with the code they arrived
-- with. It only ever attaches a referrer to a profile that doesn't have one yet.
create function public.redeem_referral_code(p_code text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_referrer_id uuid;
  v_already uuid;
begin
  if v_uid is null or p_code is null or trim(p_code) = '' then
    return false;
  end if;

  select referred_by into v_already from public.profiles where id = v_uid;
  if v_already is not null then
    return false;
  end if;

  select id into v_referrer_id
  from public.profiles
  where referral_code = upper(trim(p_code));

  if v_referrer_id is null or v_referrer_id = v_uid then
    return false;
  end if;

  update public.profiles
     set referred_by = v_referrer_id
   where id = v_uid and referred_by is null;

  return found;
end;
$$;

revoke all on function public.redeem_referral_code(text) from public, anon;
grant execute on function public.redeem_referral_code(text) to authenticated;

-- Fires once: when a referred customer's FIRST EVER order reaches 'delivered', both sides
-- get credited. security definer because the caller updating the order (panel / admin /
-- whatsapp bot) is never granted column access to profiles.credit_balance directly.
create function public.grant_referral_reward()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_referred_by uuid;
  v_already_granted timestamptz;
  v_prior_delivered int;
begin
  if new.status = 'delivered' and old.status is distinct from 'delivered' then
    select referred_by, referral_reward_granted_at into v_referred_by, v_already_granted
    from public.profiles where id = new.customer_id;

    if v_referred_by is not null and v_already_granted is null then
      select count(*) into v_prior_delivered
      from public.orders
      where customer_id = new.customer_id and status = 'delivered' and id <> new.id;

      if v_prior_delivered = 0 then
        update public.profiles
           set credit_balance = credit_balance + 40,
               referral_reward_granted_at = now()
         where id = new.customer_id;

        update public.profiles
           set credit_balance = credit_balance + 50
         where id = v_referred_by;
      end if;
    end if;
  end if;
  return new;
end;
$$;

create trigger orders_grant_referral_reward
  after update on public.orders
  for each row execute function public.grant_referral_reward();

-- =========================================================
-- Spending credit: orders learns a discount, place_order learns to apply it
-- =========================================================
alter table public.orders
  add column if not exists discount_amount numeric(10, 2) not null default 0 check (discount_amount >= 0);

-- Discounts can't be edited after the fact either, same as the amounts above it.
create or replace function public.guard_order_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.customer_id <> old.customer_id
     or new.restaurant_id <> old.restaurant_id
     or new.subtotal <> old.subtotal
     or new.delivery_fee <> old.delivery_fee
     or new.total <> old.total
     or new.discount_amount <> old.discount_amount
     or new.order_number <> old.order_number
     or new.channel <> old.channel then
    raise exception 'Order customer, restaurant and amounts cannot be changed';
  end if;

  if new.status <> old.status then
    if not (
      (old.status in ('pending', 'accepted') and new.status in ('preparing', 'cancelled'))
      or (old.status = 'preparing'        and new.status in ('out_for_delivery', 'cancelled'))
      or (old.status = 'out_for_delivery' and new.status in ('delivered', 'cancelled'))
      or (old.status = 'preparing'        and new.status = 'pending')
      or (old.status = 'out_for_delivery' and new.status = 'preparing')
      or (old.status = 'delivered'        and new.status = 'out_for_delivery')
    ) then
      raise exception 'Invalid order status change: % -> %', old.status, new.status;
    end if;
    new.status_updated_at = now();
  end if;

  if new.rider_id is distinct from old.rider_id and new.rider_id is not null then
    if not exists (
      select 1 from public.riders r
      where r.id = new.rider_id and r.is_active
        and (r.restaurant_id is null or r.restaurant_id = new.restaurant_id)
    ) then
      raise exception 'Invalid rider for this order';
    end if;
  end if;

  if new.status <> 'cancelled' then
    new.cancelled_by = null;
  end if;

  return new;
end;
$$;

drop function if exists public.place_order_core(uuid, public.order_channel, uuid, jsonb, uuid, text, numeric);
drop function if exists public.place_order(uuid, jsonb, uuid, text, numeric);

create function public.place_order_core(
  p_uid uuid,
  p_channel public.order_channel,
  p_restaurant_id uuid,
  p_items jsonb,
  p_address_id uuid,
  p_notes text,
  p_expected_total numeric,
  p_apply_credit boolean default false  -- spend the customer's full credit_balance on this order
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := p_uid;
  v_profile record;
  v_address record;
  v_restaurant record;
  v_phone text;
  v_notes text := nullif(trim(coalesce(p_notes, '')), '');
  v_bad_name text;
  v_subtotal numeric(10, 2);
  v_pre_discount_total numeric(10, 2);
  v_discount numeric(10, 2) := 0;
  v_total numeric(10, 2);
  v_order_id uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  if p_items is null
     or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0
     or jsonb_array_length(p_items) > 50 then
    raise exception 'invalid_items';
  end if;

  if exists (
    select 1 from jsonb_to_recordset(p_items) as x (id uuid, quantity int, variant text)
    where x.id is null or x.quantity is null or x.quantity < 1 or x.quantity > 20
       or coalesce(x.variant, 'full') not in ('full', 'half')
  ) then
    raise exception 'invalid_items';
  end if;

  if (select count(distinct (x.id, coalesce(x.variant, 'full')))
      from jsonb_to_recordset(p_items) as x (id uuid, quantity int, variant text))
     <> jsonb_array_length(p_items) then
    raise exception 'invalid_items';
  end if;

  if v_notes is not null and char_length(v_notes) > 300 then
    raise exception 'notes_too_long';
  end if;

  select full_name, phone, is_blocked, credit_balance into v_profile
  from public.profiles where id = v_uid;
  if coalesce(v_profile.is_blocked, false) then
    raise exception 'account_blocked';
  end if;

  select * into v_address
  from public.customer_addresses
  where id = p_address_id and user_id = v_uid;
  if not found then
    raise exception 'invalid_address';
  end if;

  v_phone := coalesce(v_address.phone, v_profile.phone);
  if v_phone is null then
    raise exception 'phone_required';
  end if;
  if v_profile.full_name is null or trim(v_profile.full_name) = '' then
    raise exception 'name_required';
  end if;

  select * into v_restaurant
  from public.restaurants
  where id = p_restaurant_id and is_active;
  if not found then
    raise exception 'restaurant_unavailable';
  end if;

  if not v_restaurant.is_accepting_orders then
    raise exception 'restaurant_paused';
  end if;

  if not public.is_within_hours(
       v_restaurant.opening_time, v_restaurant.closing_time, v_restaurant.closed_days, now()
     ) then
    raise exception 'restaurant_closed';
  end if;

  select coalesce(mi.name, 'An item') into v_bad_name
  from jsonb_to_recordset(p_items) as x (id uuid, quantity int, variant text)
  left join public.menu_items mi
    on mi.id = x.id and mi.restaurant_id = p_restaurant_id
  where mi.id is null
     or not mi.is_available
     or (coalesce(x.variant, 'full') = 'half' and mi.half_price is null)
  limit 1;
  if found then
    raise exception 'item_unavailable' using detail = v_bad_name;
  end if;

  select sum(
           case when coalesce(x.variant, 'full') = 'half' then mi.half_price else mi.price end
           * x.quantity
         ) into v_subtotal
  from jsonb_to_recordset(p_items) as x (id uuid, quantity int, variant text)
  join public.menu_items mi on mi.id = x.id;

  if v_subtotal < v_restaurant.min_order_amount then
    raise exception 'below_minimum' using detail = v_restaurant.min_order_amount::text;
  end if;

  v_pre_discount_total := v_subtotal + v_restaurant.delivery_fee;

  if p_apply_credit then
    v_discount := least(coalesce(v_profile.credit_balance, 0), v_pre_discount_total);
  end if;
  v_total := v_pre_discount_total - v_discount;

  if p_expected_total is distinct from v_total then
    raise exception 'price_changed' using detail = v_total::text;
  end if;

  select id into v_order_id
  from public.orders
  where customer_id = v_uid
    and restaurant_id = p_restaurant_id
    and subtotal = v_subtotal
    and total = v_total
    and placed_at > now() - interval '15 seconds'
  order by placed_at desc
  limit 1;
  if found then
    return v_order_id;
  end if;

  if (select count(*) from public.orders
      where customer_id = v_uid and placed_at > now() - interval '10 minutes') >= 5 then
    raise exception 'too_many_orders';
  end if;

  insert into public.orders (
    customer_id, restaurant_id, subtotal, delivery_fee, discount_amount, total, payment_method,
    customer_name, customer_phone, delivery_address, customer_notes, channel
  )
  values (
    v_uid, p_restaurant_id, v_subtotal, v_restaurant.delivery_fee, v_discount, v_total, 'cod',
    trim(v_profile.full_name), v_phone,
    jsonb_build_object(
      'label', v_address.label,
      'address_line', v_address.address_line,
      'landmark', v_address.landmark,
      'phone', v_address.phone,
      'lat', v_address.latitude,
      'lng', v_address.longitude
    ),
    v_notes, p_channel
  )
  returning id into v_order_id;

  if v_discount > 0 then
    update public.profiles set credit_balance = credit_balance - v_discount where id = v_uid;
  end if;

  insert into public.order_items (order_id, menu_item_id, item_name, unit_price, quantity, line_total, variant)
  select v_order_id,
         mi.id,
         mi.name || case when coalesce(x.variant, 'full') = 'half' then ' (Half)' else '' end,
         case when coalesce(x.variant, 'full') = 'half' then mi.half_price else mi.price end,
         x.quantity,
         case when coalesce(x.variant, 'full') = 'half' then mi.half_price else mi.price end * x.quantity,
         coalesce(x.variant, 'full')
  from jsonb_to_recordset(p_items) as x (id uuid, quantity int, variant text)
  join public.menu_items mi on mi.id = x.id;

  return v_order_id;
end;
$$;

revoke all on function public.place_order_core(uuid, public.order_channel, uuid, jsonb, uuid, text, numeric, boolean)
  from public, anon, authenticated;
grant execute on function public.place_order_core(uuid, public.order_channel, uuid, jsonb, uuid, text, numeric, boolean)
  to service_role;

create function public.place_order(
  p_restaurant_id uuid,
  p_items jsonb,
  p_address_id uuid,
  p_notes text,
  p_expected_total numeric,
  p_apply_credit boolean default false
)
returns uuid
language sql
security definer
set search_path = ''
as $$
  select public.place_order_core(
    (select auth.uid()), 'web', p_restaurant_id, p_items, p_address_id, p_notes, p_expected_total, p_apply_credit
  );
$$;

revoke all on function public.place_order(uuid, jsonb, uuid, text, numeric, boolean) from public, anon;
grant execute on function public.place_order(uuid, jsonb, uuid, text, numeric, boolean) to authenticated;

-- =========================================================
-- Loyalty nudge: restaurant-optional "N orders -> a reward"
-- =========================================================
alter table public.restaurants
  add column if not exists loyalty_enabled boolean not null default false,
  add column if not exists loyalty_orders_required smallint not null default 5
    check (loyalty_orders_required between 1 and 50),
  add column if not exists loyalty_reward_text text check (char_length(loyalty_reward_text) <= 120);

create table public.loyalty_redemptions (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  customer_id uuid not null references public.profiles (id) on delete cascade,
  redeemed_at timestamptz not null default now()
);

create index loyalty_redemptions_lookup_idx
  on public.loyalty_redemptions (restaurant_id, customer_id, redeemed_at desc);

alter table public.loyalty_redemptions enable row level security;

create policy "loyalty redemptions: admin all"
  on public.loyalty_redemptions for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

grant select, insert, update, delete on public.loyalty_redemptions to authenticated;
grant all on public.loyalty_redemptions to service_role;
revoke all on public.loyalty_redemptions from anon;

-- The logged-in customer's own progress at one restaurant (shown on its page).
create function public.my_loyalty_progress(p_restaurant_id uuid)
returns table (enabled boolean, orders_required smallint, reward_text text, progress bigint)
language sql
security definer
set search_path = ''
as $$
  select
    r.loyalty_enabled,
    r.loyalty_orders_required,
    r.loyalty_reward_text,
    (
      select count(*)
      from public.orders o
      where o.customer_id = (select auth.uid())
        and o.restaurant_id = p_restaurant_id
        and o.status = 'delivered'
        and o.placed_at > coalesce(
          (select max(lr.redeemed_at) from public.loyalty_redemptions lr
           where lr.restaurant_id = p_restaurant_id and lr.customer_id = (select auth.uid())),
          '-infinity'::timestamptz
        )
    )
  from public.restaurants r
  where r.id = p_restaurant_id;
$$;

revoke all on function public.my_loyalty_progress(uuid) from public, anon;
grant execute on function public.my_loyalty_progress(uuid) to authenticated;

-- Panel-only: every customer of this restaurant with at least one delivered order, and their
-- current progress since their last redemption (service_role only -- the panel has no account).
create function public.list_loyalty_progress(p_restaurant_id uuid)
returns table (customer_id uuid, customer_name text, phone text, progress bigint)
language sql
security definer
set search_path = ''
as $$
  select
    p.id,
    p.full_name,
    p.phone,
    (
      select count(*)
      from public.orders o
      where o.customer_id = p.id
        and o.restaurant_id = p_restaurant_id
        and o.status = 'delivered'
        and o.placed_at > coalesce(
          (select max(lr.redeemed_at) from public.loyalty_redemptions lr
           where lr.restaurant_id = p_restaurant_id and lr.customer_id = p.id),
          '-infinity'::timestamptz
        )
    ) as progress
  from public.profiles p
  where exists (
    select 1 from public.orders o2
    where o2.customer_id = p.id and o2.restaurant_id = p_restaurant_id and o2.status = 'delivered'
  );
$$;

revoke all on function public.list_loyalty_progress(uuid) from public, anon, authenticated;
grant execute on function public.list_loyalty_progress(uuid) to service_role;

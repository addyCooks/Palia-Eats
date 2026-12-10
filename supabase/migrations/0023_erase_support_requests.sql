-- BUG-018: deleting your account promises to remove your name and phone number for good, but
-- erase_customer() (0018) never touched support_requests — a customer who ever used the Help
-- form kept their typed name, email and phone there in plain text after deletion. Run once in
-- Supabase Dashboard -> SQL Editor, AFTER 0022_customer_order_cancel.sql.

create or replace function public.erase_customer(p_uid uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.orders
    where customer_id = p_uid and status in ('pending', 'accepted', 'preparing', 'out_for_delivery')
  ) then
    raise exception 'active_order';
  end if;

  update public.orders
     set customer_name = 'Deleted customer',
         customer_phone = '',
         customer_notes = null,
         delivery_address = jsonb_build_object('label', 'Deleted', 'address_line', 'Address removed')
   where customer_id = p_uid;

  update public.order_ratings set comment = null where customer_id = p_uid;

  -- The topic/message/status stay (support still needs its own history of what was asked and
  -- answered), but the fields that identify the person go, same as the orders above.
  update public.support_requests
     set name = null,
         contact_email = null,
         contact_phone = null
   where user_id = p_uid;
end;
$$;

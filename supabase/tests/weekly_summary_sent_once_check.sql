-- PaliaEats: self-test for notification_log_weekly_summary_once (BUG-025, migration 0024).
-- Safe to run any time in the SQL Editor. Uses a temporary restaurant and ALWAYS rolls back.
-- Expected final message:
--   "ALL WEEKLY_SUMMARY_SENT_ONCE CHECKS PASSED (everything rolled back on purpose)"

do $$
declare
  n int;
begin
  -- ============ 1. First 'sent' row for a week+recipient: fine ============
  insert into public.notification_log (order_id, channel, recipient_type, event, recipient, status)
    values (null, 'email', 'restaurant', 'weekly_summary_2026-01-05', 'owner@example.com', 'sent');

  -- ============ 2. A second 'sent' row for the SAME week+recipient: blocked ============
  begin
    insert into public.notification_log (order_id, channel, recipient_type, event, recipient, status)
      values (null, 'email', 'restaurant', 'weekly_summary_2026-01-05', 'owner@example.com', 'sent');
    raise exception 'FAIL: a second sent row for the same week and recipient was allowed';
  exception when unique_violation then
    null; -- expected
  end;

  -- ============ 3. A different week for the same recipient: not blocked by #1 ============
  insert into public.notification_log (order_id, channel, recipient_type, event, recipient, status)
    values (null, 'email', 'restaurant', 'weekly_summary_2026-01-12', 'owner@example.com', 'sent');

  -- ============ 4. The same week for a different recipient: not blocked by #1 ============
  insert into public.notification_log (order_id, channel, recipient_type, event, recipient, status)
    values (null, 'email', 'restaurant', 'weekly_summary_2026-01-05', 'other@example.com', 'sent');

  -- ============ 5. A 'failed' attempt never blocks a later real send (retries stay possible) ============
  insert into public.notification_log (order_id, channel, recipient_type, event, recipient, status, error)
    values (null, 'email', 'restaurant', 'weekly_summary_2026-01-19', 'owner@example.com', 'failed', 'smtp down');
  insert into public.notification_log (order_id, channel, recipient_type, event, recipient, status, error)
    values (null, 'email', 'restaurant', 'weekly_summary_2026-01-19', 'owner@example.com', 'failed', 'smtp still down');
  insert into public.notification_log (order_id, channel, recipient_type, event, recipient, status)
    values (null, 'email', 'restaurant', 'weekly_summary_2026-01-19', 'owner@example.com', 'sent');
  select count(*) into n from public.notification_log
    where event = 'weekly_summary_2026-01-19' and recipient = 'owner@example.com' and status = 'sent';
  if n <> 1 then raise exception 'FAIL: the retry after two failed attempts did not record as sent'; end if;

  -- ============ 6. An order-linked event (order_id not null) is untouched by this index ============
  insert into public.notification_log (order_id, channel, recipient_type, event, recipient, status)
    values (gen_random_uuid(), 'email', 'restaurant', 'order_placed', 'owner@example.com', 'sent');

  raise exception 'ALL WEEKLY_SUMMARY_SENT_ONCE CHECKS PASSED (everything rolled back on purpose)';
end $$;

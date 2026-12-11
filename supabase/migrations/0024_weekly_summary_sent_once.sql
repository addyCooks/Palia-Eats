-- BUG-025: every other notification type gets "at most one successful send" enforced by
-- notification_log_sent_once (0008_order_foundation.sql), a unique index on (order_id, event,
-- channel, recipient_type) where status = 'sent'. The weekly summary always logs with
-- order_id = null (lib/email/summary-emails.ts), and Postgres treats null as distinct from
-- null, so two 'sent' rows for the same week and restaurant never collide on that index --
-- this event type was never actually covered by the database-level safety net its neighbours
-- have. Run once in Supabase Dashboard -> SQL Editor, AFTER 0023_erase_support_requests.sql.

create unique index notification_log_weekly_summary_once
  on public.notification_log (event, recipient)
  where channel = 'email' and order_id is null and status = 'sent';

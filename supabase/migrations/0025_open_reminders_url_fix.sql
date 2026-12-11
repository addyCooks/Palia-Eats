-- BUG-026: the open-reminders job (0014) was never updated to the production custom domain
-- used by the two cron jobs added later (0019) -- it still calls the bare paliaeats.vercel.app
-- address. Harmless today only because Vercel's project-name subdomain aliases the current
-- production deployment by default. Run once in Supabase Dashboard -> SQL Editor, after
-- 0024_weekly_summary_sent_once.sql.

update public.cron_keys
  set url = 'https://www.paliaeats.online/api/cron/open-reminders'
  where name = 'open_reminders';

-- To check: select name, url from public.cron_keys; -- all three rows should now share the
-- www.paliaeats.online host.

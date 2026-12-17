-- Provision installmate_reminder_token in Supabase Vault.
-- The token's SHA-256 digest is pinned by api/reminders.js.
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('installmate-due-reminders', '*/5 * * * *', $job$
  select net.http_post(
    url := 'https://installmates.vercel.app/api/reminders',
    headers := jsonb_build_object('Authorization', 'Bearer ' || token.decrypted_secret,
                                  'Content-Type', 'application/json'),
    body := '{}'::jsonb, timeout_milliseconds := 25000)
  from vault.decrypted_secrets token
  where token.name = 'installmate_reminder_token'
    and (now() at time zone 'Asia/Tehran')::time >= time '09:00'
    and (now() at time zone 'Asia/Tehran')::time < time '21:00';
$job$);

-- DAMEO moved to its own server (Dec 2, 2026). daily_tick() still woke the daily-winner function on the old
-- cloud project, so no daily-winner message was sent. Point it at the server's own gateway (Kong inside Docker)
-- and make sure the scheduled jobs exist (a schema-only restore does not carry cron jobs or auth triggers).
create extension if not exists pg_net;
do $$
declare d text;
begin
  d := pg_get_functiondef('public.daily_tick()'::regprocedure);
  execute replace(d, 'https://reymdxmzfgctdhowndye.supabase.co', 'http://kong:8000');
end $$;
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('dameo-daily-tick', '*/5 * * * *', 'select public.daily_tick()');
    perform cron.schedule('dameo-clock-sweep', '15 seconds', 'select public.finish_expired_games()');
  end if;
end $$;
-- the profile trigger was also missing after the move (restored by hand on Dec 2)
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

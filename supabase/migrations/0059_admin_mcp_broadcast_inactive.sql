-- Admin MCP (Dec 4, 2026): a bot message to everyone who has NOT opened the game today (Tashkent day).
-- Reuses the existing broadcast tables (0024): the recipient list is frozen when the broadcast is created, each person
-- gets it at most once, and the `broadcast-pump` edge function sends it (5 a second). Only the service role may call
-- these (the admin-mcp edge function). Every send is written to admin_audit_logs with via = 'claude-mcp'.
--  * mcp_broadcast_inactive(text, reason, send=false) — send=false only counts (dry run); send=true creates the broadcast
--  * mcp_broadcast_status(id)                       — progress of one broadcast (null = the newest one)
--  * mcp_broadcast_cancel(id, reason)               — stops a broadcast that is still sending
--  * broadcast_pump_tick()                          — cron, every minute: wakes broadcast-pump while something is sending
-- Additive only: players' data, coins and ratings are not touched.

create extension if not exists pg_net;

-- reachable bot users with no profile activity since 00:00 Tashkent today (incl. people who pressed /start but never played)
create or replace function public._mcp_inactive_today() returns table (tg_id bigint)
language sql stable security definer set search_path = public as $$
  select s.tg_id from public.bot_subscribers s
  where not s.blocked
    and not exists (select 1 from public.profiles p
                     where p.tg_id = s.tg_id
                       and p.last_seen >= (date_trunc('day', now() at time zone 'Asia/Tashkent') at time zone 'Asia/Tashkent'));
$$;

create or replace function public.broadcast_pump_tick() returns void
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.broadcasts where status = 'sending' and created_at > now() - interval '6 hours')
     and exists (select 1 from pg_extension where extname = 'pg_net') then
    perform net.http_post(url := 'http://kong:8000/functions/v1/broadcast-pump', body := '{}'::jsonb,
                          headers := '{"Content-Type":"application/json"}'::jsonb, timeout_milliseconds := 55000);
  end if;
end $$;

create or replace function public.mcp_broadcast_inactive(p_text text, p_reason text, p_send boolean default false) returns json
language plpgsql security definer set search_path = public as $$
declare b public.broadcasts; n int; reachable int;
begin
  if p_text is null or length(btrim(p_text)) = 0 or length(p_text) > 4000 then return json_build_object('error', 'text must be 1-4000 chars'); end if;
  select count(*) into n from public._mcp_inactive_today();
  select count(*) into reachable from public.bot_subscribers where not blocked;
  if not coalesce(p_send, false) then
    return json_build_object('dry_run', true, 'recipients', n, 'reachable_total', reachable, 'opened_today', reachable - n,
                             'approx_minutes', ceil(n / 200.0), 'text', p_text);
  end if;
  if coalesce(btrim(p_reason), '') = '' then return json_build_object('error', 'reason required'); end if;
  if exists (select 1 from public.broadcasts where status = 'sending' and created_at > now() - interval '1 day') then
    return json_build_object('error', 'another broadcast is still sending');
  end if;
  if exists (select 1 from public.admin_audit_logs where action = 'broadcast.inactive' and created_at > now() - interval '12 hours') then
    return json_build_object('error', 'an inactive-players message was already sent in the last 12 hours');
  end if;
  insert into public.broadcasts (admin_id, text, with_button, reason) values (public._mcp_admin(), p_text, true, p_reason) returning * into b;
  insert into public.broadcast_deliveries (broadcast_id, tg_id) select b.id, i.tg_id from public._mcp_inactive_today() i;
  get diagnostics n = row_count;
  update public.broadcasts set total = n, status = case when n = 0 then 'done' else 'sending' end, finished_at = case when n = 0 then now() end
   where id = b.id;
  insert into public.admin_audit_logs (admin_id, action, target_type, target_id, reason, details)
  values (public._mcp_admin(), 'broadcast.inactive', 'broadcast', b.id::text, p_reason,
          jsonb_build_object('via', 'claude-mcp', 'recipients', n, 'chars', length(p_text)));
  perform public.broadcast_pump_tick();
  return json_build_object('ok', true, 'broadcast_id', b.id, 'recipients', n, 'approx_minutes', ceil(n / 200.0));
end $$;

create or replace function public.mcp_broadcast_status(p_id bigint default null) returns json
language sql stable security definer set search_path = public as $$
  select coalesce((select row_to_json(x) from (
    select b.id, left(b.text, 120) as text, b.status, b.total, b.sent, b.failed, b.blocked, b.created_at, b.finished_at,
           (select count(*) from public.broadcast_deliveries d where d.broadcast_id = b.id and d.status in ('pending', 'sending')) as remaining
      from public.broadcasts b where b.id = coalesce(p_id, (select max(id) from public.broadcasts))) x),
    json_build_object('error', 'broadcast not found'));
$$;

create or replace function public.mcp_broadcast_cancel(p_id bigint, p_reason text) returns json
language plpgsql security definer set search_path = public as $$
begin
  update public.broadcasts set status = 'cancelled', finished_at = now() where id = p_id and status = 'sending';
  if not found then return json_build_object('error', 'not sending (already done, cancelled or missing)'); end if;
  insert into public.admin_audit_logs (admin_id, action, target_type, target_id, reason, details)
  values (public._mcp_admin(), 'broadcast.cancel', 'broadcast', p_id::text, coalesce(p_reason, ''), jsonb_build_object('via', 'claude-mcp'));
  return json_build_object('cancelled', p_id);
end $$;

do $$
declare f text;
begin
  foreach f in array array['_mcp_inactive_today()', 'broadcast_pump_tick()', 'mcp_broadcast_inactive(text, text, boolean)',
                           'mcp_broadcast_status(bigint)', 'mcp_broadcast_cancel(bigint, text)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;

-- wake the sender every minute while a broadcast is sending (idle otherwise)
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('dameo-broadcast-pump', '* * * * *', 'select public.broadcast_pump_tick()');
  end if;
end $$;

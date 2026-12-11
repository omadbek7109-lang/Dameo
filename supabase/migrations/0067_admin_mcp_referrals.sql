-- Admin MCP (Dec 11, 2026): referral overview — who invited how many people (via the referral link) and how many
-- games those people have played. Read-only; service role only (the admin-mcp edge function).
--  * mcp_referral_stats(days)   — totals + top 25 inviters (all-time counts, plus how many joined in the window)
--  * mcp_referral_list(player)  — one inviter's invited people with their games

create or replace function public.mcp_referral_stats(p_days int default 30) returns json
language sql stable security definer set search_path = public as $$
  with r as (
    select r.inviter_id, r.created_at, r.status, coalesce(p.rated_games, 0) as games
      from public.referrals r join public.profiles p on p.id = r.invitee_id
  )
  select json_build_object(
    'window_days', p_days,
    'totals', (select json_build_object(
        'invited', count(*),
        'invited_in_window', count(*) filter (where created_at > now() - make_interval(days => p_days)),
        'played_2_plus', count(*) filter (where games >= 2),
        'played_none', count(*) filter (where games = 0),
        'inviters', count(distinct inviter_id)) from r),
    'top', coalesce((select json_agg(t order by t.invited desc, t.games_total desc) from (
        select coalesce(p.username, p.tg_id::text) as inviter, p.tg_id,
               count(*) as invited,
               count(*) filter (where r.created_at > now() - make_interval(days => p_days)) as invited_in_window,
               count(*) filter (where r.games >= 2) as played_2_plus,
               count(*) filter (where r.games = 0) as played_none,
               sum(r.games) as games_total,
               round(avg(r.games), 1) as avg_games
          from r join public.profiles p on p.id = r.inviter_id
         group by p.id, p.username, p.tg_id
         order by count(*) desc, sum(r.games) desc
         limit 25) t), '[]'::json));
$$;

create or replace function public.mcp_referral_list(p_q text, p_limit int default 100) returns json
language plpgsql stable security definer set search_path = public as $$
declare me public.profiles;
begin
  select * into me from public.mcp_find(p_q) limit 1;
  if not found then return json_build_object('error', 'player not found', 'query', p_q); end if;
  return json_build_object(
    'inviter', coalesce(me.username, me.tg_id::text), 'tg_id', me.tg_id,
    'invited', (select count(*) from public.referrals where inviter_id = me.id),
    'people', coalesce((select json_agg(x order by x.joined desc) from (
        select coalesce(p.username, p.tg_id::text) as username, p.tg_id, r.created_at as joined, r.status,
               coalesce(p.rated_games, 0) as games, p.wins, p.losses, p.rating, p.last_seen
          from public.referrals r join public.profiles p on p.id = r.invitee_id
         where r.inviter_id = me.id
         order by r.created_at desc
         limit greatest(1, least(coalesce(p_limit, 100), 500))) x), '[]'::json));
end $$;

do $$
declare f text;
begin
  foreach f in array array['mcp_referral_stats(int)', 'mcp_referral_list(text, int)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;

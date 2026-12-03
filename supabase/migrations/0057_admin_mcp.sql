-- Admin MCP (Dec 2026): read-only fair-play reports and a few audited admin actions for the `admin-mcp` edge function,
-- which the owner connects to Claude. Only the service role may call these (the edge function checks its own secret).
--  * mcp_find(q)              — player by username, Telegram id or uuid
--  * mcp_player_report(q, d)  — rating, opponents, daily gains, last games, new accounts that lost to the player
--  * mcp_suspicious(d)        — server-wide: one-sided pairs, "feeder" accounts, biggest gainers
--  * mcp_player_games(q, opp, d) — game list with ids (to choose what to revert)
--  * mcp_revert(ids, reason)  — takes back the rating of those games from both sides (rating_history + daily points too)
--  * mcp_ban / mcp_unban, mcp_log — audited in admin_audit_logs (admin = the super admin, details.via = 'claude-mcp')

create or replace function public._mcp_admin() returns uuid language sql stable security definer set search_path = public as $$
  select id from public.profiles where tg_id = 7550418397 limit 1;
$$;

create or replace function public.mcp_find(p_q text) returns setof public.profiles
language sql stable security definer set search_path = public as $$
  select p.* from public.profiles p
  where p.id::text = trim(p_q)
     or p.tg_id::text = trim(p_q)
     or lower(p.username) = lower(trim(both '@ ' from p_q))
  union
  select p.* from public.profiles p
  where length(trim(p_q)) >= 4 and p.username ilike '%' || trim(both '@ ' from p_q) || '%'
    and not exists (select 1 from public.profiles x where x.id::text = trim(p_q) or x.tg_id::text = trim(p_q) or lower(x.username) = lower(trim(both '@ ' from p_q)))
  limit 5;
$$;

-- one player's rated games with the player's own side
create or replace function public._mcp_games(p_uid uuid, p_since timestamptz)
returns table (id uuid, ended_at timestamptz, opp_id uuid, virtual_id uuid, won boolean, lost boolean, delta int, opp_delta int,
               moves int, how text, note text, tc int)
language sql stable security definer set search_path = public as $$
  select m.id, m.ended_at,
         case when m.white_id = p_uid then m.black_id else m.white_id end,
         m.virtual_id,
         (m.result = 'white' and m.white_id = p_uid) or (m.result = 'black' and m.black_id = p_uid),
         (m.result = 'white' and m.black_id = p_uid) or (m.result = 'black' and m.white_id = p_uid),
         case when m.white_id = p_uid then m.white_delta else m.black_delta end,
         case when m.white_id = p_uid then m.black_delta else m.white_delta end,
         m.move_count, m.result_reason, m.rating_note, m.time_control
  from public.matches m
  where (m.white_id = p_uid or m.black_id = p_uid) and m.rating_applied and m.ended_at >= p_since;
$$;

create or replace function public.mcp_player_report(p_q text, p_days int default 7) returns json
language plpgsql stable security definer set search_path = public as $$
declare p public.profiles; n int; since timestamptz := now() - make_interval(days => greatest(1, least(coalesce(p_days, 7), 60)));
begin
  select count(*) into n from public.mcp_find(p_q);
  if n = 0 then return json_build_object('error', 'player not found', 'query', p_q); end if;
  if n > 1 then
    return json_build_object('error', 'several players match — use the exact username, Telegram id or uuid',
      'matches', (select json_agg(json_build_object('id', f.id, 'username', f.username, 'tg_id', f.tg_id, 'rating', f.rating)) from public.mcp_find(p_q) f));
  end if;
  select * into p from public.mcp_find(p_q);
  return json_build_object(
    'player', json_build_object('id', p.id, 'username', p.username, 'tg_id', p.tg_id, 'rating', p.rating, 'rated_games', p.rated_games,
                                'wins', p.wins, 'losses', p.losses, 'draws', p.draws, 'joined', p.created_at, 'last_seen', p.last_seen,
                                'banned_until', p.banned_until, 'ban_reason', p.ban_reason),
    'window_days', extract(day from now() - since)::int,
    'opponents', (select coalesce(json_agg(t order by t.games desc), '[]') from (
        select coalesce(o.username, vp.nickname, '?') as opponent, case when g.virtual_id is not null then 'virtual' else 'player' end as kind,
               o.tg_id as opp_tg_id, o.created_at as opp_joined, o.rated_games as opp_rated_games,
               count(*) as games, count(*) filter (where g.won) as won, count(*) filter (where g.lost) as lost,
               sum(g.delta) as rating_gained, round(avg(g.moves)) as avg_moves,
               count(*) filter (where g.lost is false and g.won and g.how = 'resign') as opp_resigned,
               count(*) filter (where g.note = 'pair-limit') as pair_limited
        from public._mcp_games(p.id, since) g
        left join public.profiles o on o.id = g.opp_id
        left join public.virtual_players vp on vp.id = g.virtual_id
        group by 1, 2, 3, 4, 5 order by count(*) desc limit 30) t),
    'per_day', (select coalesce(json_agg(t order by t.day), '[]') from (
        select (g.ended_at at time zone 'Asia/Tashkent')::date as day, count(*) as games, count(*) filter (where g.won) as won,
               sum(g.delta) as rating_change, sum(greatest(g.delta, 0)) as daily_points, count(*) filter (where g.virtual_id is not null) as vs_virtual
        from public._mcp_games(p.id, since) g group by 1) t),
    'last_games', (select coalesce(json_agg(t), '[]') from (
        select g.id as match_id, g.ended_at, coalesce(o.username, vp.nickname, '?') as opponent,
               case when g.won then 'win' when g.lost then 'loss' else 'draw' end as result, g.how, g.moves, g.delta, g.note, g.tc
        from public._mcp_games(p.id, since) g
        left join public.profiles o on o.id = g.opp_id
        left join public.virtual_players vp on vp.id = g.virtual_id
        order by g.ended_at desc limit 40) t),
    'new_accounts_that_lost_to_player', (select coalesce(json_agg(t order by t.lost_to_player desc), '[]') from (
        select o.username, o.tg_id, o.created_at as joined, o.rated_games, o.rating,
               count(*) as lost_to_player,
               (select count(distinct case when x.white_id = o.id then x.black_id else x.white_id end) from public.matches x
                 where (x.white_id = o.id or x.black_id = o.id) and x.rating_applied and x.virtual_id is null) as their_distinct_opponents
        from public._mcp_games(p.id, since) g join public.profiles o on o.id = g.opp_id
        where g.won and o.created_at > now() - interval '14 days'
        group by o.id, o.username, o.tg_id, o.created_at, o.rated_games, o.rating limit 20) t)
  );
end $$;

create or replace function public.mcp_suspicious(p_days int default 3) returns json
language sql stable security definer set search_path = public as $$
  with since as (select now() - make_interval(days => greatest(1, least(coalesce(p_days, 3), 30))) as t),
  pvp as (
    select m.id, least(m.white_id, m.black_id) as a, greatest(m.white_id, m.black_id) as b,
           case when m.result = 'white' then m.white_id when m.result = 'black' then m.black_id end as winner,
           case when m.result = 'white' then m.white_delta when m.result = 'black' then m.black_delta else 0 end as gain,
           m.move_count, m.result_reason
    from public.matches m, since
    where m.rating_applied and m.virtual_id is null and not coalesce(m.vs_bot, false) and m.black_id is not null and m.ended_at >= since.t
  ),
  pairs as (
    select a, b, count(*) as games, count(*) filter (where winner = a) as a_won, count(*) filter (where winner = b) as b_won,
           sum(gain) filter (where winner = a) as a_gain, sum(gain) filter (where winner = b) as b_gain,
           round(avg(move_count)) as avg_moves, count(*) filter (where result_reason = 'resign') as resigns
    from pvp group by a, b having count(*) >= 4
  ),
  one_sided as (
    select case when a_won >= b_won then a else b end as winner_id, case when a_won >= b_won then b else a end as loser_id,
           games, greatest(a_won, b_won) as wins, coalesce(case when a_won >= b_won then a_gain else b_gain end, 0) as points, avg_moves, resigns
    from pairs where greatest(a_won, b_won) >= 0.8 * games
  ),
  gainers as (
    select u.uid, sum(greatest(u.d, 0)) as points, count(*) as games
    from (select m.white_id as uid, m.white_delta as d from public.matches m, since where m.rating_applied and m.ended_at >= since.t
          union all
          select m.black_id, m.black_delta from public.matches m, since where m.rating_applied and m.black_id is not null and m.ended_at >= since.t) u
    group by u.uid order by 2 desc limit 15
  )
  select json_build_object(
    'window_days', (select extract(day from now() - t)::int from since),
    'one_sided_pairs', (select coalesce(json_agg(json_build_object(
        'winner', w.username, 'winner_tg', w.tg_id, 'loser', l.username, 'loser_tg', l.tg_id,
        'loser_joined', l.created_at, 'loser_rated_games', l.rated_games,
        'loser_distinct_opponents', (select count(distinct case when x.white_id = l.id then x.black_id else x.white_id end) from public.matches x
                                      where (x.white_id = l.id or x.black_id = l.id) and x.rating_applied and x.virtual_id is null),
        'games', s.games, 'winner_won', s.wins, 'points_to_winner', s.points, 'avg_moves', s.avg_moves, 'resigns', s.resigns)
        order by s.points desc), '[]')
      from one_sided s join public.profiles w on w.id = s.winner_id join public.profiles l on l.id = s.loser_id),
    'top_gainers', (select coalesce(json_agg(json_build_object('username', p.username, 'tg_id', p.tg_id, 'rating', p.rating,
        'points', g.points, 'games', g.games, 'joined', p.created_at) order by g.points desc), '[]')
      from gainers g join public.profiles p on p.id = g.uid)
  );
$$;

create or replace function public.mcp_player_games(p_q text, p_opponent text default null, p_days int default 7) returns json
language plpgsql stable security definer set search_path = public as $$
declare p public.profiles; o public.profiles; n int;
begin
  select count(*) into n from public.mcp_find(p_q);
  if n <> 1 then return json_build_object('error', case when n = 0 then 'player not found' else 'several players match' end); end if;
  select * into p from public.mcp_find(p_q);
  if p_opponent is not null and trim(p_opponent) <> '' then
    select count(*) into n from public.mcp_find(p_opponent);
    if n <> 1 then return json_build_object('error', case when n = 0 then 'opponent not found' else 'several opponents match' end); end if;
    select * into o from public.mcp_find(p_opponent);
  end if;
  return json_build_object('player', p.username, 'opponent', o.username, 'games', (select coalesce(json_agg(t order by t.ended_at desc), '[]') from (
    select g.id as match_id, g.ended_at, coalesce(x.username, vp.nickname, '?') as opponent,
           case when g.won then 'win' when g.lost then 'loss' else 'draw' end as result, g.how, g.moves, g.delta, g.opp_delta, g.note
    from public._mcp_games(p.id, now() - make_interval(days => greatest(1, least(coalesce(p_days, 7), 60)))) g
    left join public.profiles x on x.id = g.opp_id
    left join public.virtual_players vp on vp.id = g.virtual_id
    where o.id is null or g.opp_id = o.id
    limit 200) t));
end $$;

-- Takes back the rating of these games from both sides: profiles / virtual players, a 'revert' line in the rating
-- history, the deltas set to 0 (so the daily rating loses those points too). Games are kept; win/loss counts stay.
create or replace function public.mcp_revert(p_match_ids uuid[], p_reason text) returns json
language plpgsql security definer set search_path = public as $$
declare m public.matches; done int := 0; skipped int := 0; per jsonb := '{}'::jsonb; nr int;
begin
  if coalesce(trim(p_reason), '') = '' then return json_build_object('error', 'reason required'); end if;
  if coalesce(array_length(p_match_ids, 1), 0) = 0 or array_length(p_match_ids, 1) > 200 then return json_build_object('error', '1-200 match ids'); end if;
  for m in select * from public.matches where id = any(p_match_ids) for update loop
    if not m.rating_applied or m.rating_note = 'reverted' or (coalesce(m.white_delta, 0) = 0 and coalesce(m.black_delta, 0) = 0) then
      skipped := skipped + 1; continue;
    end if;
    if coalesce(m.white_delta, 0) <> 0 then
      update public.profiles set rating = rating - m.white_delta where id = m.white_id returning rating into nr;
      insert into public.rating_history (user_id, match_id, rating, source, delta) values (m.white_id, m.id, nr, 'revert', -m.white_delta);
      per := jsonb_set(per, array[m.white_id::text], to_jsonb(coalesce((per ->> m.white_id::text)::int, 0) - m.white_delta));
    end if;
    if coalesce(m.black_delta, 0) <> 0 then
      if m.virtual_id is not null then
        update public.virtual_players set rating = rating - m.black_delta where id = m.virtual_id;
      else
        update public.profiles set rating = rating - m.black_delta where id = m.black_id returning rating into nr;
        insert into public.rating_history (user_id, match_id, rating, source, delta) values (m.black_id, m.id, nr, 'revert', -m.black_delta);
        per := jsonb_set(per, array[m.black_id::text], to_jsonb(coalesce((per ->> m.black_id::text)::int, 0) - m.black_delta));
      end if;
    end if;
    update public.matches set white_delta = 0, black_delta = 0, rating_note = 'reverted' where id = m.id;
    done := done + 1;
  end loop;
  insert into public.admin_audit_logs (admin_id, action, target_type, target_id, reason, details)
  values (public._mcp_admin(), 'rating.revert', 'matches', array_to_string(p_match_ids[1:5], ','), p_reason,
          jsonb_build_object('via', 'claude-mcp', 'reverted', done, 'skipped', skipped, 'match_ids', to_jsonb(p_match_ids), 'rating_change', per));
  return json_build_object('reverted', done, 'skipped', skipped,
    'rating_change', (select coalesce(json_agg(json_build_object('username', p.username, 'change', (per ->> p.id::text)::int, 'rating_now', p.rating)), '[]')
                      from public.profiles p where per ? p.id::text));
end $$;

create or replace function public.mcp_ban(p_q text, p_hours int, p_reason text) returns json
language plpgsql security definer set search_path = public as $$
declare p public.profiles; n int; until timestamptz;
begin
  if coalesce(trim(p_reason), '') = '' then return json_build_object('error', 'reason required'); end if;
  if p_hours is null or p_hours < 1 or p_hours > 24 * 365 then return json_build_object('error', 'hours 1..8760'); end if;
  select count(*) into n from public.mcp_find(p_q);
  if n <> 1 then return json_build_object('error', case when n = 0 then 'player not found' else 'several players match' end); end if;
  select * into p from public.mcp_find(p_q);
  if p.tg_id = 7550418397 then return json_build_object('error', 'cannot ban the super admin'); end if;
  until := now() + make_interval(hours => p_hours);
  update public.profiles set banned_until = until, ban_reason = p_reason where id = p.id;
  insert into public.admin_audit_logs (admin_id, action, target_type, target_id, reason, details)
  values (public._mcp_admin(), 'user.ban', 'profile', p.id::text, p_reason, jsonb_build_object('via', 'claude-mcp', 'hours', p_hours, 'until', until, 'username', p.username));
  return json_build_object('banned', p.username, 'until', until);
end $$;

create or replace function public.mcp_unban(p_q text, p_reason text) returns json
language plpgsql security definer set search_path = public as $$
declare p public.profiles; n int;
begin
  select count(*) into n from public.mcp_find(p_q);
  if n <> 1 then return json_build_object('error', case when n = 0 then 'player not found' else 'several players match' end); end if;
  select * into p from public.mcp_find(p_q);
  update public.profiles set banned_until = null, ban_reason = null where id = p.id;
  insert into public.admin_audit_logs (admin_id, action, target_type, target_id, reason, details)
  values (public._mcp_admin(), 'user.unban', 'profile', p.id::text, coalesce(p_reason, ''), jsonb_build_object('via', 'claude-mcp', 'username', p.username));
  return json_build_object('unbanned', p.username);
end $$;

create or replace function public.mcp_log(p_action text, p_target text, p_reason text, p_details jsonb default '{}') returns void
language sql security definer set search_path = public as $$
  insert into public.admin_audit_logs (admin_id, action, target_type, target_id, reason, details)
  values (public._mcp_admin(), p_action, 'profile', p_target, p_reason, coalesce(p_details, '{}') || jsonb_build_object('via', 'claude-mcp'));
$$;

do $$
declare f text;
begin
  foreach f in array array['_mcp_admin()', 'mcp_find(text)', '_mcp_games(uuid, timestamptz)', 'mcp_player_report(text, int)', 'mcp_suspicious(int)',
                           'mcp_player_games(text, text, int)', 'mcp_revert(uuid[], text)', 'mcp_ban(text, int, text)', 'mcp_unban(text, text)',
                           'mcp_log(text, text, text, jsonb)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;

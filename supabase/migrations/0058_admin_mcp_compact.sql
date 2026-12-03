-- Admin MCP, compact answers (Dec 2026): fewer rows so each check costs Claude less. suspicious() returns only
-- real red flags (loser with <=3 opponents, or brand-new with few games), top 5 gainers; the report keeps 15 games.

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
        group by 1, 2, 3, 4, 5 order by count(*) desc limit 12) t),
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
        order by g.ended_at desc limit 15) t),
    'new_accounts_that_lost_to_player', (select coalesce(json_agg(t order by t.lost_to_player desc), '[]') from (
        select o.username, o.tg_id, o.created_at as joined, o.rated_games, o.rating,
               count(*) as lost_to_player,
               (select count(distinct case when x.white_id = o.id then x.black_id else x.white_id end) from public.matches x
                 where (x.white_id = o.id or x.black_id = o.id) and x.rating_applied and x.virtual_id is null) as their_distinct_opponents
        from public._mcp_games(p.id, since) g join public.profiles o on o.id = g.opp_id
        where g.won and o.created_at > now() - interval '14 days'
        group by o.id, o.username, o.tg_id, o.created_at, o.rated_games, o.rating) t
        where t.their_distinct_opponents <= 3 or t.rated_games < 15)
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
  flagged as (
    select s.*, l.username as loser, l.tg_id as loser_tg, l.created_at as loser_joined, l.rated_games as loser_rated_games,
           (select count(distinct case when x.white_id = l.id then x.black_id else x.white_id end) from public.matches x
             where (x.white_id = l.id or x.black_id = l.id) and x.rating_applied and x.virtual_id is null) as loser_opponents
    from one_sided s join public.profiles l on l.id = s.loser_id
    where s.points > 0
  ),
  gainers as (
    select u.uid, sum(greatest(u.d, 0)) as points, count(*) as games
    from (select m.white_id as uid, m.white_delta as d from public.matches m, since where m.rating_applied and m.ended_at >= since.t
          union all
          select m.black_id, m.black_delta from public.matches m, since where m.rating_applied and m.black_id is not null and m.ended_at >= since.t) u
    group by u.uid order by 2 desc limit 5
  )
  select json_build_object(
    'window_days', (select extract(day from now() - t)::int from since),
    'note', 'only pairs where the loser played 3 or fewer different opponents, or joined in the last 3 days with under 20 rated games',
    'suspicious_pairs', (select coalesce(json_agg(json_build_object(
        'winner', w.username, 'loser', f.loser, 'loser_tg', f.loser_tg, 'loser_joined', f.loser_joined,
        'loser_games', f.loser_rated_games, 'loser_opponents', f.loser_opponents,
        'games', f.games, 'won', f.wins, 'points', f.points, 'avg_moves', f.avg_moves, 'resigns', f.resigns)
        order by f.points desc), '[]')
      from (select * from flagged
            where loser_opponents <= 3 or (loser_joined > now() - interval '3 days' and loser_rated_games < 20)
            order by points desc limit 10) f
      join public.profiles w on w.id = f.winner_id),
    'top_gainers', (select coalesce(json_agg(json_build_object('username', p.username, 'tg_id', p.tg_id, 'rating', p.rating,
        'points', g.points, 'games', g.games) order by g.points desc), '[]')
      from gainers g join public.profiles p on p.id = g.uid)
  );
$$;

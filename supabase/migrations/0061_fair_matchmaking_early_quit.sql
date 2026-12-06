-- DAMEO 0061 (Dec 7, 2026): fair matchmaking + no free early quits.
-- 1) quick_match: for the first 10 seconds of a search, a top-30 player and a player rated under 1000 are not paired
--    (either way). After 10 s of both searching the limit opens, so nobody waits forever (bots still come at ~18 s).
-- 2) apply_match_result: a live game that ended by resign or timeout before move 12 used to change nothing, so a weaker
--    player could start, not move and let the clock run out to dodge a loss against a strong one. Now the side that
--    resigned / timed out loses 10–25 (floor 100); the winner gets nothing; noted 'early-quit' (not counted in the
--    5-games-per-pair limit). Draws, bot (virtual) games and other short games stay as before (0 for both).
-- Copies of 0045 quick_match and 0046 apply_match_result with only those changes. Past games are not touched.

create or replace function public.quick_match(p_time integer) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); me public.profiles; other public.matchmaking_queue; m public.matches; flip boolean; since timestamptz; blk timestamptz;
        top30 int; my_since timestamptz;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_time is null or p_time not in (180, 300, 480) then raise exception 'bad time control'; end if;
  blk := public._playban_until(uid);
  if blk is not null then
    update public.matchmaking_queue set last_seen = '-infinity' where user_id = uid;
    return json_build_object('match_id', null, 'blocked_until', blk, 'reason', 'early-quit', 'server_now', clock_timestamp(), 'time_control', p_time);
  end if;
  select * into me from public.profiles where id = uid;
  -- 0061: for the first 10 s of a search a top-30 player and a player under 1000 are not paired (either way)
  select p.rating into top30 from public.profiles p order by p.rating desc offset 29 limit 1;
  select case when q.last_seen > now() - interval '15 seconds' and q.time_control = p_time then q.created_at end into my_since
    from public.matchmaking_queue q where q.user_id = uid;
  select q.* into other from public.matchmaking_queue q
   where q.user_id <> uid and q.last_seen > now() - interval '15 seconds' and q.time_control = p_time
     and public._playban_until(q.user_id) is null
     and (top30 is null
          or not ((me.rating >= top30 and q.rating < 1000) or (me.rating < 1000 and q.rating >= top30))
          or (q.created_at < now() - interval '10 seconds' and my_since < now() - interval '10 seconds'))
   order by abs(q.rating - me.rating), q.created_at limit 1 for update skip locked;
  if found then
    update public.matchmaking_queue set last_seen = '-infinity' where user_id in (uid, other.user_id);
    flip := random() < 0.5;
    insert into public.matches (white_id, black_id, status, rated, started_at, time_control, white_ms, black_ms, turn_started_at)
    values (case when flip then uid else other.user_id end, case when flip then other.user_id else uid end, 'active', true, now(),
            p_time, p_time * 1000, p_time * 1000, now())
    returning * into m;
    return json_build_object('match_id', m.id, 'time_control', p_time);
  end if;
  insert into public.matchmaking_queue (user_id, rating, created_at, last_seen, time_control) values (uid, me.rating, now(), now(), p_time)
  on conflict (user_id) do update set
    rating = excluded.rating,
    created_at = case when public.matchmaking_queue.last_seen < now() - interval '15 seconds'
                        or public.matchmaking_queue.time_control <> excluded.time_control
                      then now() else public.matchmaking_queue.created_at end,
    time_control = excluded.time_control,
    last_seen = now()
  returning created_at into since;
  return json_build_object('match_id', null, 'searching_since', since, 'server_now', clock_timestamp(), 'time_control', p_time);
end $$;

create or replace function public.apply_match_result(p_match uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  m public.matches%rowtype; w public.profiles%rowtype; b public.profiles%rowtype; v public.virtual_players%rowtype;
  ws numeric; wd int; bd int; vd int; d int; opp int; note text; pair_games int; src text; quit_side text; q int;
begin
  select * into m from public.matches where id = p_match for update;
  if not found or m.status <> 'finished' or m.rating_applied or not m.rated then return; end if;
  if m.black_id is null and m.virtual_id is null then return; end if;            -- old practice bot: never rated
  ws := case m.result when 'white' then 1 when 'draw' then 0.5 else 0 end;
  src := case when m.virtual_id is not null then 'virtual' else 'pvp' end;
  select * into w from public.profiles where id = m.white_id for update;
  if m.virtual_id is not null then
    select * into v from public.virtual_players where id = m.virtual_id for update;
  else
    select * into b from public.profiles where id = m.black_id for update;
    -- 0061: a player who resigned or let the clock run out before move 12 loses rating; the winner gets nothing
    if coalesce(m.move_count, 0) < 12 and m.result_reason = 'resign' and m.result in ('white', 'black') then
      quit_side := case when m.result = 'white' then 'black' else 'white' end;
      q := abs(public._elo_delta(0, 0, 0));
      if quit_side = 'white' then
        q := least(q, greatest(0, w.rating - 100));
        update public.profiles set rating = rating - q, rated_games = rated_games + 1, last_delta = -q, losses = losses + 1, current_streak = 0 where id = w.id;
        update public.profiles set rated_games = rated_games + 1, last_delta = 0, wins = wins + 1 where id = b.id;
        insert into public.rating_history (user_id, match_id, rating, source, delta) values (w.id, m.id, w.rating - q, src, -q), (b.id, m.id, b.rating, src, 0);
        update public.matches set rating_applied = true, white_delta = -q, black_delta = 0, rating_note = 'early-quit' where id = m.id;
      else
        q := least(q, greatest(0, b.rating - 100));
        update public.profiles set rating = rating - q, rated_games = rated_games + 1, last_delta = -q, losses = losses + 1, current_streak = 0 where id = b.id;
        update public.profiles set rated_games = rated_games + 1, last_delta = 0, wins = wins + 1 where id = w.id;
        insert into public.rating_history (user_id, match_id, rating, source, delta) values (b.id, m.id, b.rating - q, src, -q), (w.id, m.id, w.rating, src, 0);
        update public.matches set rating_applied = true, white_delta = 0, black_delta = -q, rating_note = 'early-quit' where id = m.id;
      end if;
      return;
    end if;
    -- the same pair: at most 5 rated games per 24 h
    select count(*) into pair_games from public.matches x
     where x.id <> m.id and x.rating_applied and coalesce(x.rating_note, 'short') = 'short' and x.ended_at > now() - interval '24 hours'
       and ((x.white_id = m.white_id and x.black_id = m.black_id) or (x.white_id = m.black_id and x.black_id = m.white_id));
    if pair_games >= 5 then note := 'pair-limit'; end if;
  end if;

  if note = 'pair-limit' then
    update public.matches set rating_applied = true, white_delta = 0, black_delta = 0, rating_note = note where id = m.id;
    return;
  end if;

  -- Elo (K = 40), one number for both sides: White gets d, Black (or the virtual player) gets −d
  d := public._elo_delta(ws, w.rating, coalesce(b.rating, v.rating));
  -- ended before 12 moves: nobody's rating changes (0045)
  if coalesce(m.move_count, 0) < 12 then
    note := 'short';
    d := 0;
  end if;
  -- the floor (100) and the virtual players' ceiling (3000) keep it zero-sum: nobody gains more than the other loses
  opp := coalesce(b.rating, v.rating);
  if d < 0 then
    d := greatest(d, least(0, 100 - w.rating));                                -- White can't drop below 100
    if v.id is not null then d := greatest(d, least(0, opp - 3000)); end if;   -- virtual can't rise above 3000
  elsif d > 0 then
    d := least(d, greatest(0, opp - 100));                                     -- Black / virtual can't drop below 100
  end if;
  wd := d;
  update public.profiles
     set rating = rating + wd, rated_games = rated_games + 1, last_delta = wd,
         wins = wins + (m.result = 'white')::int, losses = losses + (m.result = 'black')::int, draws = draws + (m.result = 'draw')::int,
         current_streak = case when m.result = 'white' then current_streak + 1 else 0 end,
         best_streak = greatest(best_streak, case when m.result = 'white' then current_streak + 1 else 0 end)
   where id = w.id;
  insert into public.rating_history (user_id, match_id, rating, source, delta) values (w.id, m.id, w.rating + wd, src, wd);

  if m.virtual_id is not null then
    bd := -d;
    update public.virtual_players set rating = rating + bd where id = v.id;
  else
    bd := -d;
    update public.profiles
       set rating = rating + bd, rated_games = rated_games + 1, last_delta = bd,
           wins = wins + (m.result = 'black')::int, losses = losses + (m.result = 'white')::int, draws = draws + (m.result = 'draw')::int,
           current_streak = case when m.result = 'black' then current_streak + 1 else 0 end,
           best_streak = greatest(best_streak, case when m.result = 'black' then current_streak + 1 else 0 end)
     where id = b.id;
    insert into public.rating_history (user_id, match_id, rating, source, delta) values (b.id, m.id, b.rating + bd, src, bd);
  end if;

  update public.matches set rating_applied = true, white_delta = wd, black_delta = bd, rating_note = note where id = m.id;
  perform public._ach_check(w.id, m.id);
  if m.black_id is not null then perform public._ach_check(m.black_id, m.id); end if;
end $$;

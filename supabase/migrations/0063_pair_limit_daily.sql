-- DAMEO 0063 (Dec 8, 2026): the 5-rated-games-per-pair limit, made simple.
-- Before: counted over the last 24 hours (rolling) and draws counted too, so players saw "sometimes points, sometimes
-- not" (games from last evening still blocked this morning). Now: counted per Tashkent day (resets 00:00 like the
-- daily rating) and draws do not count. Same function as 0061 otherwise. Past games are not touched.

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
     where x.id <> m.id and x.rating_applied and coalesce(x.rating_note, 'short') = 'short' and x.result <> 'draw'
       and x.ended_at >= (date_trunc('day', now() at time zone 'Asia/Tashkent') at time zone 'Asia/Tashkent')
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

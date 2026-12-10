-- DAMEO 0066 (Dec 10, 2026): virtual players — new names, ratings by level, and fixed ratings.
-- Their ratings had drifted (Pro at 165-519, a beginner at 3000) because they moved with every game. Now:
--  1) every virtual player gets a new name (by gender, unique, never a real player's username) and a rating for its level:
--     beginner 1100-1400, normal 1600-2200, pro 2500-3000 (random inside the range so they look natural);
--  2) apply_match_result no longer changes a virtual player's rating (players still win/lose 10-25 against them;
--     the virtual player's wins/losses still count). Same function as 0063 otherwise.
-- Players' data, past games (they show the new names) and the virtual players' stats/avatars are not touched.

do $$
declare r record; pool text[]; cand text; used text[] := array[]::text[]; i int; nn text; old text; n int := 0;
        fpool text[] := array['Malika','Dilnoza','Shahzoda','Madina','Nilufar','Sabina','Kamola','Dildora','Ziyoda','Munisa','Feruza','Gavhar','Laylo','Nodira','Shoira','Yulduz','Zilola','Mohinur','Hilola','Sitora','Charos','Nargiza_s','Durdona','Oydin','Rayhona','Sevara','Umida','Xurshida','Lobar','Barno'];
        mpool text[] := array['Javohir','Sardorbek','Jasur','Bekzod','Doston','Shoxrux','Ulugbek','Farrux','Akmal','Bobur_07','Islom','Temur','Otabek','Sherzod','Nodirbek','Asadbek','Mirzo','Abbos','Diyor','Elyor','Komil','Rustam_01','Sanjar','Zafar','Behruz','Firdavs','Ibrohim','Lochin','Muhammadali','Oybek'];
        xpool text[] := array['Shatranjchi','Damkachi','Taxta_ustasi','Qora_dona','Oq_dona','Strateg','Yulduzcha','Shamol','Chaqmoq','Lochin_uz','Burgut','Toshkent_01','Samarqand','Andijon_07','Farg_ona'];
begin
  -- free the old names first (they are unique)
  update public.virtual_players set nickname = 'v_' || left(replace(id::text, '-', ''), 12);
  for r in select id, gender, level from public.virtual_players order by sort, created_at loop
    pool := case r.gender when 'f' then fpool when 'm' then mpool else xpool || fpool || mpool end;
    nn := null;
    for i in 1 .. array_length(pool, 1) loop
      cand := pool[i];
      if cand = any(used) then continue; end if;
      if exists (select 1 from public.profiles p where lower(p.username) = lower(cand)) then continue; end if;
      nn := cand; exit;
    end loop;
    if nn is null then   -- pool used up: add a number
      loop
        n := n + 1; nn := pool[1 + (n % array_length(pool, 1))] || '_' || (10 + n)::text;
        exit when not (nn = any(used)) and not exists (select 1 from public.profiles p where lower(p.username) = lower(nn));
      end loop;
    end if;
    used := used || nn;
    update public.virtual_players
       set nickname = nn,
           rating = case r.level when 'beginner' then 1100 + floor(random() * 301)::int
                                 when 'pro' then 2500 + floor(random() * 501)::int
                                 else 1600 + floor(random() * 601)::int end
     where id = r.id;
  end loop;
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
  -- the floor (100) keeps it zero-sum between players; virtual players' ratings are fixed (0066), so no limit there
  opp := coalesce(b.rating, v.rating);
  if d < 0 then
    d := greatest(d, least(0, 100 - w.rating));                                -- White can't drop below 100
  elsif d > 0 and v.id is null then
    d := least(d, greatest(0, opp - 100));                                     -- Black can't drop below 100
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
    bd := -d;   -- 0066: the virtual player's rating stays as set for its level (wins/losses still count)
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

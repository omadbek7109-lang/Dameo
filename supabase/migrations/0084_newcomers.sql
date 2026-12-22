-- DAMEO 0084 (Dec 22, 2026): a kinder start for players up to Level 5 (rating under 1700).
--  1) quick_match: top players (top 30, at least 2000, and Afsonas) are never paired with a player under 1700. Replaces the
--     "top 30 vs under 1000" rule (0061) and "Afsonas play everyone" (0072) for these players only.
--  2) virtual_match: a player under 1700 meets a beginner / normal virtual player near his rating, and the server plays it
--     like a learning person of matching strength (matches.bot_skill 0..8). The strength follows his level and his last 5
--     rated games: easier after losses, harder after wins. No result is scripted. Players from 1700 up: as before.
--  3) Levels 1 and 2 (rating under 1400): losing to a VIRTUAL player costs half the points. A win gives the same 10-25;
--     games between two real players are unchanged (the winner gains what the loser loses).
-- The app still tells players that a DAMEO virtual player comes when no real one is found. Past games, ratings and coins
-- are not touched. Re-runnable.

alter table public.matches add column if not exists bot_skill smallint;

create or replace function public._novice_skill(p_uid uuid) returns int
language plpgsql stable security definer set search_path = public as $$
declare r int; g int; s int; w int; l int;
begin
  select rating, rated_games into r, g from public.profiles where id = p_uid;
  if r is null or r >= 1700 then return null; end if;
  if g < 3 then return 0; end if;                                  -- the very first games
  s := case when r < 1300 then 2 when r < 1400 then 3 when r < 1500 then 4 when r < 1600 then 5 else 6 end;
  select count(*) filter (where won), count(*) filter (where lost) into w, l from (
    select ((m.result = 'white') = (m.white_id = p_uid)) and m.result <> 'draw' as won,
           ((m.result = 'white') <> (m.white_id = p_uid)) and m.result <> 'draw' as lost
      from public.matches m
     where m.status = 'finished' and m.rated and m.move_count >= 12 and (m.white_id = p_uid or m.black_id = p_uid)
     order by m.ended_at desc limit 5) x;
  s := s + case when w - l >= 4 then 2 when w - l >= 2 then 1 when w - l <= -4 then -3 when w - l <= -2 then -2 when w - l < 0 then -1 else 0 end;
  return greatest(0, least(8, s));
end $$;
revoke all on function public._novice_skill(uuid) from public, anon, authenticated;

create or replace function public.quick_match(p_time integer) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); me public.profiles; other public.matchmaking_queue; m public.matches; flip boolean; since timestamptz; blk timestamptz;
        top30 int; metop boolean;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_time is null or p_time not in (180, 300, 480) then raise exception 'bad time control'; end if;
  blk := public._playban_until(uid);
  if blk is not null then
    update public.matchmaking_queue set last_seen = '-infinity' where user_id = uid;
    return json_build_object('match_id', null, 'blocked_until', blk, 'reason', 'early-quit', 'server_now', clock_timestamp(), 'time_control', p_time);
  end if;
  select * into me from public.profiles where id = uid;
  -- 0084: a top player (top 30 by rating, at least 2000, or an Afsona) and a player up to Level 5 (rating under 1700) are
  -- never paired, either way; a virtual player comes instead. Two friends can still play through a challenge or a room.
  select p.rating into top30 from public.profiles p where not exists (select 1 from public.prestige pr where pr.user_id = p.id)
   order by p.rating desc offset 29 limit 1;
  metop := me.rating >= greatest(coalesce(top30, 2000), 2000) or exists (select 1 from public.prestige pr where pr.user_id = uid);
  select q.* into other from public.matchmaking_queue q
   where q.user_id <> uid and q.last_seen > now() - interval '15 seconds' and q.time_control = p_time
     and public._playban_until(q.user_id) is null
     and not ((metop and q.rating < 1700)
              or (me.rating < 1700 and (q.rating >= greatest(coalesce(top30, 2000), 2000) or exists (select 1 from public.prestige pr where pr.user_id = q.user_id))))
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

create or replace function public.virtual_match(p_time integer) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); q public.matchmaking_queue; me public.profiles; v public.virtual_players; m public.matches; prev record; existing uuid; blk timestamptz; sk int;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_time is null or p_time not in (180, 300, 480) then raise exception 'bad time control'; end if;
  if public._is_banned(uid) then raise exception 'account restricted'; end if;
  select id into existing from public.matches
   where status = 'active' and not vs_bot and uid in (white_id, black_id) and created_at > now() - interval '2 minutes'
   order by created_at desc limit 1;
  if existing is not null then return json_build_object('match_id', existing, 'virtual', null); end if;
  blk := public._playban_until(uid);
  if blk is not null then return json_build_object('match_id', null, 'reason', 'blocked', 'blocked_until', blk); end if;
  if not public._virtual_active() then return json_build_object('match_id', null, 'reason', 'disabled'); end if;
  select * into q from public.matchmaking_queue where user_id = uid for update;
  if not found or q.last_seen < now() - interval '20 seconds' or q.time_control <> p_time then
    return json_build_object('match_id', null, 'reason', 'not-searching');
  end if;
  if q.created_at > now() - interval '18 seconds' then return json_build_object('match_id', null, 'reason', 'too-early'); end if;
  select * into me from public.profiles where id = uid;
  -- 0084: up to Level 5 → a beginner / normal virtual player near the player's rating, the ones not met for longest first
  sk := public._novice_skill(uid);
  if sk is not null then
    select d.* into v from public.virtual_players d
      left join lateral (select max(x.created_at) as last from public.matches x where x.white_id = uid and x.virtual_id = d.id) pl on true
     where d.enabled and d.level in ('beginner', 'normal') and d.rating <= me.rating + 700
     order by (pl.last is not null and pl.last > now() - interval '3 hours'), abs(d.rating - me.rating) * (0.5 + random()) limit 1;
    if v.id is not null and v.id = (select x.virtual_id from public.matches x where x.white_id = uid and x.virtual_id is not null order by x.created_at desc limit 1) then
      select d.* into v from public.virtual_players d
       where d.enabled and d.level in ('beginner', 'normal') and d.id <> v.id order by abs(d.rating - me.rating) * (0.5 + random()) limit 1;
    end if;
  end if;
  if v.id is null then
  select * into v from public._virtual_on_duty() d
   where not exists (select 1 from public.matches x where x.white_id = uid and x.virtual_id = d.id)
   order by random() * (1 + abs(d.rating - me.rating) / 250.0) limit 1;
  if not found then
    select * into v from public.virtual_players d
     where d.enabled and not exists (select 1 from public.matches x where x.white_id = uid and x.virtual_id = d.id)
     order by random() * (1 + abs(d.rating - me.rating) / 250.0) limit 1;
  end if;
  if not found then
    select d.* into v from public.virtual_players d
      left join lateral (select max(x.created_at) as last from public.matches x where x.white_id = uid and x.virtual_id = d.id) pl on true
     where d.enabled
       and d.id is distinct from (select x.virtual_id from public.matches x where x.white_id = uid and x.virtual_id is not null order by x.created_at desc limit 1)
     order by pl.last asc nulls first, random() limit 1;
  end if;
  if not found then select * into v from public.virtual_players d where d.enabled order by random() limit 1; end if;
  end if;
  if v.id is null then return json_build_object('match_id', null, 'reason', 'disabled'); end if;
  update public.matchmaking_queue set last_seen = '-infinity' where user_id = uid;
  for prev in select id, move_count, rated from public.matches where white_id = uid and vs_bot and status = 'active' for update loop
    if prev.move_count > 0 then
      update public.matches set status = 'finished', result = 'black', result_reason = 'resign', ended_at = now(), bot_pending = null, bot_due_at = null where id = prev.id;
      if prev.rated then perform public.apply_match_result(prev.id); end if;
    else
      update public.matches set status = 'aborted', ended_at = now(), bot_pending = null, bot_due_at = null where id = prev.id;
    end if;
  end loop;
  insert into public.matches (white_id, status, rated, vs_bot, bot_level, virtual_id, bot_skill, started_at, time_control, white_ms, black_ms, turn_started_at)
  values (uid, 'active', true, true, case v.level when 'beginner' then 'easy' when 'pro' then 'hard' else 'medium' end, v.id, sk, now(),
          p_time, p_time * 1000, p_time * 1000, now())
  returning * into m;
  return json_build_object('match_id', m.id, 'virtual', json_build_object('id', v.id, 'nickname', v.nickname, 'avatar', v.avatar,
                           'rating', v.rating, 'level', v.level, 'style', v.style, 'wins', v.wins, 'losses', v.losses, 'draws', v.draws));
end $$;

-- 3) half the loss against a virtual player below 1400 (patched in place, like 0078; not the expected version -> error, nothing changes)
do $$
declare src text := pg_get_functiondef('public.apply_match_result(uuid)'::regprocedure); a text := E'  wd := d;\n';
begin
  if position('0084' in src) > 0 then return; end if;
  if (length(src) - length(replace(src, a, ''))) <> length(a) then raise exception 'apply_match_result is not the expected version'; end if;
  execute replace(src, a, a || E'  if wd < 0 and m.virtual_id is not null and w.rating < 1400 then wd := -((1 - wd) / 2); end if;   -- 0084: Levels 1-2 lose half against a virtual player\n');
end $$;

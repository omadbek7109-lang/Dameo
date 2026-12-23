-- DAMEO 0085 (Dec 23, 2026): a new player's very first online game is against an easy virtual player, after a few seconds.
--  * quick_match: a player with no rated games yet isn't paired with people for the first 40 s; the answer says
--    first_game = true, and the app then asks for the virtual player after 4-7 s instead of 20-35 s.
--  * virtual_match: that first request is allowed from 3 s (everyone else: 18 s, as before). Strength: 0084 (skill 0).
--  * Challenges and rooms are not affected. From the second game on, everything works as before. Re-runnable.

create or replace function public.quick_match(p_time integer) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); me public.profiles; other public.matchmaking_queue; m public.matches; flip boolean; since timestamptz; blk timestamptz;
        top30 int; metop boolean; v_on boolean; first_game boolean;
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
  -- 0085: the very first online game is against an easy virtual player: a newcomer isn't paired with people for the first
  -- 40 s of his search (if no virtual player came by then, as usual). Not when virtual players are switched off.
  v_on := coalesce((select vs.enabled and (not vs.auto_off or vs.auto_state) from public.virtual_settings vs where vs.id), false);
  first_game := v_on and me.rated_games = 0
    and not exists (select 1 from public.matchmaking_queue q0 where q0.user_id = uid and q0.last_seen > now() - interval '15 seconds'
                      and q0.time_control = p_time and q0.created_at < now() - interval '40 seconds');
  select q.* into other from public.matchmaking_queue q
   where q.user_id <> uid and q.last_seen > now() - interval '15 seconds' and q.time_control = p_time
     and not first_game
     and not (v_on and q.created_at > now() - interval '40 seconds'
              and exists (select 1 from public.profiles np where np.id = q.user_id and np.rated_games = 0))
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
  return json_build_object('match_id', null, 'searching_since', since, 'server_now', clock_timestamp(), 'time_control', p_time,
                           'first_game', first_game);
end $$;

do $$
declare src text := pg_get_functiondef('public.virtual_match(integer)'::regprocedure);
        a text := '  if q.created_at > now() - interval ''18 seconds'' then';
begin
  if position('_novice_skill' in src) = 0 then raise exception '0084 is not installed'; end if;
  if position('0085' in src) > 0 then return; end if;
  if (length(src) - length(replace(src, a, ''))) <> length(a) then raise exception 'virtual_match is not the expected version'; end if;
  execute replace(src, a, E'  -- 0085: the first online game: from 3 s\n  if q.created_at > now() - (case when exists (select 1 from public.profiles np where np.id = uid and np.rated_games = 0) then interval ''3 seconds'' else interval ''18 seconds'' end) then');
end $$;

-- run after all migrations: rating of a virtual player moves with the game, name changes after 5 games, history keeps names
\set ON_ERROR_STOP 1
begin;
do $$
declare u uuid := gen_random_uuid(); v uuid; mid uuid; r0 int; r1 int; pr0 int; pr1 int; n0 text; n1 text; i int; d int; first uuid; lv record; res text;
begin
  insert into auth.users (id, email, raw_user_meta_data) values (u, 'vt@test', '{"username":"vt_tester"}');
  if not exists (select 1 from public.profiles where id = u) then raise exception 'no profile'; end if;
  select id, nickname into v, n0 from public.virtual_players where level = 'normal' and enabled order by sort limit 1;
  update public.virtual_players set rating = 1900 where id = v;
  for i in 1 .. 5 loop
    select rating into r0 from public.virtual_players where id = v; select rating into pr0 from public.profiles where id = u;
    insert into public.matches (white_id, status, rated, vs_bot, bot_level, virtual_id, started_at, created_at, move_count)
      values (u, 'active', true, true, 'medium', v, now(), now() - interval '20 minutes', case when i = 5 then 6 else 30 end) returning id into mid;
    first := coalesce(first, mid);
    if i = 5 then update public.virtual_players set games_since_rename = 9 where id = v;
      if public.virtual_rename_tick() <> 0 then raise exception 'renamed during a game'; end if;
      update public.virtual_players set games_since_rename = 4 where id = v; end if;
    res := case when i = 2 then 'black' when i = 3 then 'draw' else 'white' end;
    update public.matches set status = 'finished', result = res, result_reason = 'resign', ended_at = now() - interval '5 minutes' where id = mid;
    perform public.apply_match_result(mid); perform public.apply_match_result(mid);   -- twice: must count once
    select rating into r1 from public.virtual_players where id = v; select rating into pr1 from public.profiles where id = u;
    raise notice 'game % %: player % virtual %', i, res, pr1 - pr0, r1 - r0;
    if r1 - r0 <> -(pr1 - pr0) then raise exception 'not symmetric'; end if;
    if i in (1, 2, 4) and abs(r1 - r0) not between 10 and 25 then raise exception 'bad delta'; end if;
    if i < 5 and public.virtual_rename_tick() <> 0 then raise exception 'renamed too early'; end if;
  end loop;
  if public.virtual_rename_tick() <> 1 then raise exception 'not renamed after 5'; end if;
  select nickname, games_since_rename into n1, d from public.virtual_players where id = v;
  raise notice 'name % -> %', n0, n1;
  if n1 = n0 or d <> 0 then raise exception 'name/counter wrong'; end if;
  if (select black_name from public.match_view where id = first) <> n0 then raise exception 'history lost the old name'; end if;
  insert into public.matches (white_id, status, rated, vs_bot, bot_level, virtual_id, started_at, created_at) values (u, 'active', true, true, 'medium', v, now(), clock_timestamp() + interval '1 second') returning id into mid;
  if (select black_name from public.match_view where id = mid) <> n1 then raise exception 'new game shows the old name'; end if;
  -- the band: a pro at its floor does not sink, the player still gains
  select id into v from public.virtual_players where level = 'pro' limit 1; update public.virtual_players set rating = 2305 where id = v;
  for i in 1 .. 3 loop
    select rating into pr0 from public.profiles where id = u;
    insert into public.matches (white_id, status, rated, vs_bot, bot_level, virtual_id, started_at, move_count) values (u, 'active', true, true, 'medium', v, now(), 30) returning id into mid;
    update public.matches set status = 'finished', result = 'white', ended_at = now() where id = mid; perform public.apply_match_result(mid);
    if (select rating from public.profiles where id = u) <= pr0 then raise exception 'player got nothing'; end if;
  end loop;
  if (select rating from public.virtual_players where id = v) <> 2300 then raise exception 'floor'; end if;
  -- 200 renames each: always unique and never a real player's name
  for i in 1 .. 200 loop
    update public.virtual_players set games_since_rename = 5; delete from public.matches; perform public.virtual_rename_tick();
  end loop;
  if exists (select 1 from public.virtual_players v join public.profiles p on lower(p.username) = lower(v.nickname)) then raise exception 'real name taken'; end if;
  if (select count(*) from public.virtual_name_log) < 3000 then raise exception 'renames missing'; end if;
  raise notice 'ALL OK';
end $$;
rollback;

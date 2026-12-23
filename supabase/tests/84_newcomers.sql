-- run after all migrations: top players vs up to Level 5, matching virtual opponents, half loss on Levels 1-2
\set ON_ERROR_STOP 1
begin;
create function pg_temp.mk(n text, r int, g int default 10) returns uuid language plpgsql as $$
declare u uuid := gen_random_uuid(); begin
  insert into auth.users (id, email, raw_user_meta_data) values (u, n || '@nt', json_build_object('username', n)::jsonb);
  update public.profiles set rating = r, rated_games = g, last_seen = now() where id = u; return u; end $$;
create function pg_temp.pair(a uuid, b uuid) returns boolean language plpgsql as $$
declare r json; begin
  delete from public.matchmaking_queue;
  perform set_config('request.jwt.claim.sub', a::text, true); perform public.quick_match(300);
  perform set_config('request.jwt.claim.sub', b::text, true); r := public.quick_match(300);
  return r->>'match_id' is not null; end $$;
do $$
declare top uuid; n uuid; mid uuid; o uuid; o2 uuid; leg uuid; r json; m public.matches; v public.virtual_players; i int; res text; b0 int; b1 int; d int; last uuid;
begin
  top := pg_temp.mk('n_top', 7000); n := pg_temp.mk('n_new', 1200, 1); mid := pg_temp.mk('n_mid', 1699); o := pg_temp.mk('n_1700', 1700); leg := pg_temp.mk('n_leg', 11100);
  if pg_temp.pair(top, n) or pg_temp.pair(n, top) or pg_temp.pair(mid, top) or pg_temp.pair(leg, n) or pg_temp.pair(n, leg) then raise exception 'top met a newcomer'; end if;
  if not pg_temp.pair(top, o) or not pg_temp.pair(leg, top) or not pg_temp.pair(n, mid) or not pg_temp.pair(leg, o) then raise exception 'should be paired'; end if;
  if public._novice_skill(n) <> 0 or public._novice_skill(o) is not null or public._novice_skill(mid) <> 6 then raise exception 'skill'; end if;
  update public.matches set status = 'aborted' where status = 'active';
  perform set_config('request.jwt.claim.sub', n::text, true);
  for i in 1 .. 12 loop
    insert into public.matchmaking_queue (user_id, rating, time_control, created_at, last_seen) values (n, 1200, 300, now() - interval '25 s', now())
      on conflict (user_id) do update set created_at = excluded.created_at, last_seen = excluded.last_seen, time_control = 300;
    r := public.virtual_match(300);
    select * into m from public.matches where id = (r->>'match_id')::uuid; select * into v from public.virtual_players where id = m.virtual_id;
    if m.id is null or m.bot_skill is null or v.level = 'pro' or m.virtual_id = last then raise exception 'virtual % % %', i, m, v; end if;
    last := m.virtual_id;
    res := case when i <= 5 then 'black' else 'white' end;
    select rating into b0 from public.profiles where id = n;
    update public.matches set created_at = now() - (100 - i) * interval '1 minute', status = 'finished', result = res, result_reason = 'no-moves', move_count = 40, ended_at = clock_timestamp() where id = m.id;
    perform public.apply_match_result(m.id);
    select rating into b1 from public.profiles where id = n; select black_delta into d from public.matches where id = m.id;
    raise notice '% skill % % lvl % r% delta % (bot %)', i, m.bot_skill, res, v.level, v.rating, b1 - b0, d;
    if res = 'black' and (b1 - b0 < -13 or b1 - b0 > -5) or res = 'white' and b1 - b0 < 10 then raise exception 'delta %', b1 - b0; end if;
  end loop;
  -- a strong player: as before
  perform set_config('request.jwt.claim.sub', top::text, true);
  insert into public.matchmaking_queue (user_id, rating, time_control, created_at, last_seen) values (top, 7000, 300, now() - interval '25 s', now())
    on conflict (user_id) do update set created_at = excluded.created_at, last_seen = excluded.last_seen, time_control = 300;
  r := public.virtual_match(300);
  if (select bot_skill from public.matches where id = (r->>'match_id')::uuid) is not null or r->>'match_id' is null then raise exception 'strong player'; end if;
  raise notice 'newcomers: ok';
end $$;
rollback;

-- run after all migrations: a lobby challenge plays with the time the challenged player picked
\set ON_ERROR_STOP 1
begin;
do $$
declare a uuid; b uuid; cid uuid; mid uuid; tc int; m public.matches; r json; i int := 0;
begin
  foreach tc in array array[180, 300, 480, 60, null] loop
    i := i + 1; a := gen_random_uuid(); b := gen_random_uuid();
    insert into auth.users (id, email, raw_user_meta_data) values
      (a, 'a' || i || '@test', json_build_object('username', 'chal_a' || i)::jsonb), (b, 'b' || i || '@test', json_build_object('username', 'chal_b' || i)::jsonb);
    update public.profiles set last_seen = now() where id in (a, b);
    if tc is not null then insert into public.matchmaking_queue (user_id, rating, time_control, last_seen) values (b, 1200, tc, now()); end if;
    perform set_config('request.jwt.claim.sub', a::text, true);
    if tc is not null and (select l.time_control from public.lobby() l where l.id = b) is distinct from tc then raise exception 'lobby %', tc; end if;
    r := public.send_challenge(b); cid := (r->>'challenge_id')::uuid;
    perform set_config('request.jwt.claim.sub', b::text, true);
    tc := case when tc in (300, 480) then tc else 180 end;
    if (select c.time_control from public.incoming_challenges() c where c.id = cid) <> tc then raise exception 'incoming %', tc; end if;
    mid := (public.respond_challenge(cid, true)->>'match_id')::uuid;
    select * into m from public.matches where id = mid;
    if m.time_control <> tc or m.white_ms <> tc * 1000 or m.black_ms <> tc * 1000 or not m.rated or m.status <> 'active' then raise exception 'clock % %', tc, m; end if;
  end loop;
  if has_function_privilege('anon', 'public.lobby()', 'execute') or not has_function_privilege('authenticated', 'public.incoming_challenges()', 'execute') then raise exception 'grants'; end if;
  raise notice 'challenge time: ok';
end $$;
rollback;

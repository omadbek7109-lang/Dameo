-- run after all migrations: the first online game is against an easy virtual player, soon
\set ON_ERROR_STOP 1
begin;
create function pg_temp.mk(n text, g int) returns uuid language plpgsql as $$
declare u uuid := gen_random_uuid(); begin
  insert into auth.users (id, email, raw_user_meta_data) values (u, n || '@ft', json_build_object('username', n)::jsonb);
  update public.profiles set rated_games = g, last_seen = now() where id = u; return u; end $$;
create function pg_temp.qm(u uuid) returns json language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u::text, true); return public.quick_match(300); end $$;
do $$
declare a uuid := pg_temp.mk('ft_new', 0); b uuid := pg_temp.mk('ft_old', 5); c uuid := pg_temp.mk('ft_old2', 5); r json; m public.matches;
begin
  update public.virtual_settings set enabled = true, auto_off = false;
  r := pg_temp.qm(a); if not (r->>'first_game')::boolean then raise exception 'flag %', r; end if;
  r := pg_temp.qm(b); if r->>'match_id' is not null or (r->>'first_game')::boolean then raise exception 'old met new %', r; end if;
  r := pg_temp.qm(a); if r->>'match_id' is not null then raise exception 'new met old'; end if;
  if public.virtual_match(300)->>'reason' <> 'too-early' then raise exception 'early'; end if;
  update public.matchmaking_queue set created_at = now() - interval '5 s' where user_id in (a, b);
  perform set_config('request.jwt.claim.sub', b::text, true);
  if public.virtual_match(300)->>'reason' <> 'too-early' then raise exception 'others wait 18 s'; end if;
  perform set_config('request.jwt.claim.sub', a::text, true); r := public.virtual_match(300);
  select * into m from public.matches where id = (r->>'match_id')::uuid;
  if m.virtual_id is null or m.bot_skill <> 0 then raise exception 'first game %', r; end if;
  r := pg_temp.qm(c); if r->>'match_id' is null then raise exception 'old + old'; end if;
  -- second game: with people again
  update public.profiles set rated_games = 1 where id = a; update public.matches set status = 'aborted' where status = 'active';
  perform pg_temp.qm(b); r := pg_temp.qm(a); if r->>'match_id' is null then raise exception 'second game'; end if;
  -- no virtual player for 40 s, or switched off → people
  update public.profiles set rated_games = 0 where id = a; perform pg_temp.qm(a);
  update public.matchmaking_queue set created_at = now() - interval '41 s' where user_id = a;
  r := pg_temp.qm(b); if r->>'match_id' is null then raise exception 'after 40 s'; end if;
  update public.virtual_settings set enabled = false; perform pg_temp.qm(a); r := pg_temp.qm(b);
  if r->>'match_id' is null then raise exception 'switched off'; end if;
  raise notice 'first game: ok';
end $$;
rollback;

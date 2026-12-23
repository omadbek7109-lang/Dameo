-- run after all migrations: top players and Levels 1-5 don't see or challenge each other
\set ON_ERROR_STOP 1
begin;
create function pg_temp.mk(n text, r int) returns uuid language plpgsql as $$
declare u uuid := gen_random_uuid(); begin
  insert into auth.users (id, email, raw_user_meta_data) values (u, n || '@lg', json_build_object('username', n)::jsonb);
  update public.profiles set rating = r, rated_games = 9, last_seen = now() where id = u;
  insert into public.matchmaking_queue (user_id, rating, time_control, last_seen) values (u, r, 300, now()); return u; end $$;
create function pg_temp.can(a uuid, b uuid) returns boolean language plpgsql as $$
declare seen boolean; begin
  perform set_config('request.jwt.claim.sub', a::text, true);
  delete from public.challenges; seen := exists (select 1 from public.lobby() l where l.id = b);
  begin perform public.send_challenge(b);
  exception when others then if sqlerrm <> 'level gap' then raise; end if; if seen then raise exception 'visible'; end if; return false; end;
  if not seen then raise exception 'hidden'; end if; return true; end $$;
do $$
declare t uuid := pg_temp.mk('lg_top', 9624); l uuid := pg_temp.mk('lg_leg', 11200); n uuid := pg_temp.mk('lg_new', 1142); m uuid := pg_temp.mk('lg_1700', 1700); w uuid := pg_temp.mk('lg_1800', 1800);
begin
  if pg_temp.can(t, n) or pg_temp.can(n, t) or pg_temp.can(l, n) or pg_temp.can(n, l) then raise exception 'gap'; end if;
  if not (pg_temp.can(t, m) and pg_temp.can(m, t) and pg_temp.can(t, l) and pg_temp.can(n, m) and pg_temp.can(m, n) and pg_temp.can(w, n)) then raise exception 'ok pairs'; end if;
  raise notice 'challenge gap: ok';
end $$;
rollback;

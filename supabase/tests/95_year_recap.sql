-- run after all migrations: "2026-yil yakuni" (0095)
\set ON_ERROR_STOP 1
begin;
create function pg_temp.mk(n text) returns uuid language plpgsql as $$
declare u uuid := gen_random_uuid(); begin insert into auth.users (id, email, raw_user_meta_data) values (u, n || '@yr', json_build_object('username', n)::jsonb); return u; end $$;
create function pg_temp.eq(a text, b text, m text) returns void language plpgsql as $$ begin if a is distinct from b then raise exception '%: got %, expected %', m, a, b; end if; end $$;
create function pg_temp.game(w uuid, b uuid, r text, plies int, at timestamptz, mins int) returns void language sql as $$
  insert into public.matches (white_id, black_id, status, result, rated, move_count, created_at, started_at, ended_at)
  values (w, b, 'finished', r, false, plies, at, at, at + make_interval(mins => mins)) $$;
do $$
declare a uuid := pg_temp.mk('yr_a'); b uuid := pg_temp.mk('yr_b'); c uuid := pg_temp.mk('yr_c'); d uuid := pg_temp.mk('yr_d'); r json;
begin
  perform pg_temp.game(a, b, 'white', 41, '2026-12-01 23:30+05', 10);   -- night, win as White
  perform pg_temp.game(b, a, 'black', 40, '2026-12-02 01:00+05', 5);    -- night, win as Black
  perform pg_temp.game(b, a, 'white', 30, '2026-12-02 12:00+05', 600);  -- loss; the time is capped at 30 minutes
  perform pg_temp.game(a, c, 'draw', 60, '2026-12-03 23:00+05', 15);
  perform pg_temp.game(a, c, 'white', 1, '2026-12-04 12:00+05', 1);     -- left before a move each: not a game
  perform pg_temp.game(a, c, 'white', 50, '2027-01-01 00:00+05', 9);    -- next year
  update public.profiles set wins = 5, rated_games = 6, best_streak = 4 where id = a;
  update public.profiles set wins = 1, rated_games = 6 where id = b;
  insert into public.rating_history (user_id, rating, created_at) values (a, 1480, '2026-12-10'), (a, 1900, '2027-01-02');
  insert into public.daily_winners (day, user_id, points, wins, losses, draws, games, pvp_games, virtual_games, opponents, players) values ('2026-12-02', a, 9, 3, 0, 0, 3, 3, 0, 2, 5), ('2027-01-01', a, 9, 3, 0, 0, 3, 3, 0, 2, 5);
  r := public._year_recap(a);
  perform pg_temp.eq(concat_ws(' ', r->>'games', r->>'wins', r->>'losses', r->>'draws'), '4 2 1 1', 'games');
  perform pg_temp.eq(r->>'moves', (21 + 20 + 15 + 30)::text, 'moves');
  perform pg_temp.eq(r->>'minutes', '60', 'minutes');
  perform pg_temp.eq(r->>'days', '3', 'days');
  perform pg_temp.eq(r->>'part', 'night', 'part');
  perform pg_temp.eq(r->>'peak', '1480', 'peak');
  perform pg_temp.eq(r->>'opponents', '2', 'opponents');
  perform pg_temp.eq(concat_ws(' ', r->>'best_day', r->>'beaten', r->>'day_firsts', r->>'week_firsts'), '1 1 1 0', 'achievements');
  perform pg_temp.eq(r->'rival'->>'name' || ' ' || (r->'rival'->>'games') || ' ' || (r->'rival'->>'wins'), 'yr_b 3 2', 'rival');
  -- somebody who never played
  r := public._year_recap(d);
  perform pg_temp.eq(concat_ws(' ', r->>'games', coalesce(r->>'rival', '-'), coalesce(r->>'part', '-')), '0 - -', 'new player');
  -- only about the caller
  perform set_config('request.jwt.claim.sub', b::text, true);
  perform pg_temp.eq(public.year_recap()->>'name', 'yr_b', 'caller');
  perform pg_temp.eq(has_function_privilege('authenticated', 'public._year_recap(uuid)', 'execute')::text, 'false', 'inner is closed');
  perform pg_temp.eq(has_function_privilege('service_role', 'public._year_recap(uuid)', 'execute')::text, 'true', 'server may');
  perform pg_temp.eq(has_function_privilege('anon', 'public.year_recap()', 'execute')::text, 'false', 'anon is closed');
  perform pg_temp.eq(has_function_privilege('authenticated', 'public.year_recap()', 'execute')::text, 'true', 'player may');
end $$;
rollback;
\echo 95_year_recap OK

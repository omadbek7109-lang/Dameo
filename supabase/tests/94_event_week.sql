-- run after all migrations: Seyf, weekly points, "Hafta qiroli" (0094)
\set ON_ERROR_STOP 1
begin;
create function pg_temp.mk(n text) returns uuid language plpgsql as $$
declare u uuid := gen_random_uuid(); begin
  insert into auth.users (id, email, raw_user_meta_data) values (u, n || '@ew', json_build_object('username', n)::jsonb);
  perform public._tickets_add(u, 200); return u; end $$;
create function pg_temp.as(u uuid) returns void language sql as $$ select set_config('request.jwt.claim.sub', u::text, true) $$;
create function pg_temp.eq(a text, b text, m text) returns void language plpgsql as $$ begin if a is distinct from b then raise exception '%: got %, expected %', m, a, b; end if; end $$;
-- one bot game: ticket now, result after p_secs
create function pg_temp.bot(u uuid, p text, lvl text, res text, p_secs int default 60, m text default 'kings') returns json language plpgsql as $$
begin
  perform pg_temp.as(u); perform public.event_enter(m, 'b:' || p, lvl);
  update public.event_entries set created_at = now() - make_interval(secs => p_secs) where user_id = u and pass = 'b:' || p;
  return public.event_result('b:' || p, res); end $$;
create function pg_temp.room(h uuid, g uuid, m text default 'kings') returns text language plpgsql as $$
declare c text; begin
  update public.event_rooms set created_at = created_at - interval '1 hour' where host_id = h;
  perform pg_temp.as(h); c := public.event_room_create(m)->>'code'; if c is null then raise exception 'room'; end if;
  perform pg_temp.as(g); perform public.event_room_join(c);
  perform pg_temp.as(h); perform public.event_room_answer(c, true); perform public.event_room_started(c);
  perform public.event_enter(m, 'room:' || c || ':777', null); perform pg_temp.as(g); perform public.event_enter(m, 'room:' || c || ':777', null);
  return c; end $$;
create function pg_temp.res(u uuid, c text, r text) returns json language plpgsql as $$ begin perform pg_temp.as(u); return public.event_result('room:' || c || ':777', r); end $$;
do $$
declare a uuid := pg_temp.mk('ew_a'); b uuid := pg_temp.mk('ew_b'); c uuid := pg_temp.mk('ew_c'); r json; x text; n int; t int; bal bigint; w date := public._event_week(now());
begin
  -- bot: points by level, once per game
  perform pg_temp.eq(pg_temp.bot(a, 'g001', 'easy', 'win')->>'points', '1', 'easy');
  perform pg_temp.eq(pg_temp.bot(a, 'g002', 'medium', 'win')->>'points', '2', 'medium');
  perform pg_temp.eq(pg_temp.bot(a, 'g003', 'hard', 'win')->>'points', '3', 'hard');
  perform pg_temp.eq(pg_temp.bot(a, 'g004', 'hard', 'draw')->>'points', '1', 'draw');
  perform pg_temp.eq(pg_temp.bot(a, 'g005', 'hard', 'loss')->>'points', '0', 'loss');
  perform pg_temp.eq(public.event_result('b:g005', 'win')->>'points', '0', 'a loss cannot be changed');
  perform pg_temp.eq(public.event_result('b:g003', 'win')->>'total', '7', 'repeat adds nothing');
  perform pg_temp.eq(public.event_result('b:none', 'win')->>'error', 'entry', 'no ticket, no points');
  -- not the level the app says later, the one of the ticket; no level (old app); too fast; reload
  perform public.event_enter('kings', 'b:g010', 'easy'); perform public.event_enter('kings', 'b:g010', 'hard');
  perform pg_temp.eq((select lvl from public.event_entries where user_id = a and pass = 'b:g010'), 'easy', 'level fixed');
  perform pg_temp.eq(pg_temp.bot(a, 'g011', null, 'win')->>'points', '0', 'old app');
  perform pg_temp.eq(pg_temp.bot(a, 'g012', 'easy', 'win', 3)->>'why', 'fast', 'fast');
  perform public.event_enter('kings', 'b:g013', 'hard');
  update public.event_entries set created_at = now() - interval '2 minutes' where user_id = a and pass = 'b:g013';
  select tickets into t from public.event_tickets where user_id = a;
  perform public.event_enter('kings', 'b:g013', 'hard');
  perform pg_temp.eq((select tickets::text from public.event_tickets where user_id = a), t::text, 'reload is not charged');
  perform pg_temp.eq(public.event_result('b:g013', 'win')->>'why', 'again', 'reload gives no points');
  -- no daily limit
  for i in 1..30 loop perform pg_temp.bot(b, 'many' || i, 'easy', 'win'); end loop;
  perform pg_temp.eq(public.event_week()->'me'->>'points', '30', '30 easy wins');
  -- friends: 3 points, five games a day with the same player, contradictions
  x := pg_temp.room(a, c);
  perform pg_temp.eq(pg_temp.res(c, x, 'win')->>'points', '3', 'friend win');
  perform pg_temp.eq(pg_temp.res(a, x, 'loss')->>'points', '0', 'friend loss');
  x := pg_temp.room(a, c);
  perform pg_temp.eq(pg_temp.res(c, x, 'win')->>'points', '3', 'win reported');
  perform pg_temp.eq(pg_temp.res(a, x, 'win')->>'why', 'contradiction', 'both say win');
  perform pg_temp.eq((select points || ':' || void from public.event_results where user_id = c and game = 'room:' || x), '0:true', 'void for both');
  x := pg_temp.room(a, c); perform pg_temp.eq(pg_temp.res(c, x, 'draw')->>'points', '1', 'draw'); perform pg_temp.eq(pg_temp.res(a, x, 'draw')->>'points', '1', 'draw');
  x := pg_temp.room(c, a); perform pg_temp.eq(pg_temp.res(c, x, 'win')->>'points', '3', '4th');
  x := pg_temp.room(c, a); perform pg_temp.eq(pg_temp.res(c, x, 'win')->>'points', '3', '5th');
  x := pg_temp.room(c, a); perform pg_temp.eq(pg_temp.res(c, x, 'win')->>'why', 'limit', '6th');
  x := pg_temp.room(c, b); perform pg_temp.eq(pg_temp.res(c, x, 'win')->>'points', '3', 'another friend');
  x := pg_temp.room(a, c); perform pg_temp.eq(pg_temp.res(b, x, 'win')->>'error', 'entry', 'a stranger');
  -- the opponent never paid
  x := pg_temp.room(a, b); delete from public.event_entries where user_id = b and pass = 'room:' || x || ':777';
  perform pg_temp.eq(pg_temp.res(a, x, 'win')->>'why', 'unpaid', 'unpaid');
  -- Seyf: 2 tickets, powers 100 coins once each
  perform pg_temp.as(a); select tickets into t from public.event_tickets where user_id = a;
  perform public._wallet_apply(a, 150, 'reward', 'test', 'x', 'ew-test', null, null); select balance into bal from public.user_wallets where user_id = a;
  perform pg_temp.eq(public.event_power('b:s001', 'lupa')->>'error', 'entry', 'power without a game');
  perform public.event_enter('seyf', 'b:s001', 'easy');
  perform pg_temp.eq((select tickets::text from public.event_tickets where user_id = a), (t - 2)::text, 'seyf 2 tickets');
  perform pg_temp.eq(public.event_power('b:s001', 'lupa')->>'balance', (bal - 100)::text, 'lupa');
  perform pg_temp.eq(public.event_power('b:s001', 'lupa')->>'balance', (bal - 100)::text, 'lupa once');
  update public.user_wallets set balance = 40 where user_id = a;
  perform pg_temp.eq(public.event_power('b:s001', 'x2')->>'error', 'coins', 'not enough coins');
  perform pg_temp.eq(public.event_power('b:s001', 'zzz')->>'error', 'kind', 'kind');
  -- table: order, tie = who reached it first; banned players are out
  r := public.event_week();
  perform pg_temp.eq(r->'top'->0->>'id', b::text, 'first place'); perform pg_temp.eq(r->>'players', '3', 'players');
  if not exists (select 1 from json_array_elements(r->'top') e where e->>'id' = a::text) or r->'me'->>'rank' is null then raise exception 'me'; end if;
  -- nobody wears the title before the week is over
  if public.event_title()->>'king' is not null then raise exception 'early king'; end if;
  perform public.event_week_tick(); if exists (select 1 from public.event_week_winners) then raise exception 'early freeze'; end if;
  -- next week
  update public.event_results set week = week - 7, day = day - 7, created_at = created_at - interval '7 days';
  update public.profiles set tg_id = 991 where id = b;
  perform pg_temp.eq(public.event_week_tick()->>'frozen', '1', 'frozen'); perform pg_temp.eq(public.event_week_tick()->>'frozen', '0', 'once');
  perform pg_temp.eq(public.event_title()->>'king', b::text, 'king'); perform pg_temp.eq(public.event_title()->'times'->>b::text, '1', 'times');
  perform pg_temp.eq(public.event_week()->'last'->>'id', b::text, 'last winner'); perform pg_temp.eq(public.event_week()->'me'->>'points', '0', 'new week from 0');
  perform pg_temp.eq((select stats->>'easy' from public.event_week_winners), '30', 'audit');
  select count(*) into n from public.event_week_claim(); if n <> 1 then raise exception 'claim'; end if;
  select count(*) into n from public.event_week_claim(); if n <> 0 then raise exception 'claimed twice'; end if;
  perform public.event_week_done(w - 7, true, '', true); perform pg_temp.eq(public.event_week_tick()->>'pending', '0', 'done');
  -- a week later the title is gone
  update public.event_week_winners set week = week - 7; if public.event_title()->>'king' is not null then raise exception 'old king'; end if;
  raise notice 'event week: ok';
end $$;
-- rights: no direct table access, service functions closed
set local role authenticated;
do $$ begin
  begin perform 1 from public.event_results; raise exception 'open table'; exception when insufficient_privilege then null; end;
  begin perform public.event_week_claim(); raise exception 'open claim'; exception when insufficient_privilege then null; end;
  perform public.event_title(); perform public.event_week();
end $$;
reset role;
rollback;

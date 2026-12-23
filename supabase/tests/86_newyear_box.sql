-- run after all migrations: New Year box — one letter per account, sealed until 23:59, limits, bans, the bot's messages
\set ON_ERROR_STOP 1
begin;
create function pg_temp.mk(n text, tg bigint) returns uuid language plpgsql as $$
declare u uuid := gen_random_uuid(); begin
  insert into auth.users (id, email, raw_user_meta_data) values (u, n || '@ny', json_build_object('username', n)::jsonb);
  update public.profiles set tg_id = tg where id = u; return u; end $$;
create function pg_temp.who(u uuid) returns void language sql as $$ select set_config('request.jwt.claim.sub', coalesce(u::text, ''), true) $$;
create function pg_temp.err(q text) returns text language plpgsql as $$ begin execute q; return 'ok'; exception when others then return sqlerrm; end $$;
do $$
declare a uuid := pg_temp.mk('ny_a', 9001); b uuid := pg_temp.mk('ny_b', 9002); c uuid := pg_temp.mk('ny_c', 9003); d uuid := pg_temp.mk('ny_d', null);
  code text; code2 text; r json; n int;
begin
  if now() >= public.ny_opens_at() then raise notice 'the date has passed — skipped'; return; end if;
  perform pg_temp.who(null);
  if pg_temp.err('select public.ny_box_create()') <> 'ny:auth' then raise exception 'auth'; end if;
  perform pg_temp.who(a); r := public.ny_box(); if r->>'code' is not null then raise exception 'no box yet'; end if;
  r := public.ny_box_create(); code := r->>'code'; if length(code) <> 8 or r->>'name' <> 'ny_a' then raise exception 'create %', r; end if;
  if (public.ny_box_create())->>'code' <> code then raise exception 'one box per player'; end if;
  if pg_temp.err(format('select public.ny_letter_send(%L, %L, false)', code, 'ozimga')) <> 'ny:self' then raise exception 'self'; end if;
  perform pg_temp.who(b); code2 := (public.ny_box_create())->>'code';
  r := public.ny_box_info(code); if (r->>'wrote')::boolean or (r->>'mine')::boolean or r->>'name' <> 'ny_a' then raise exception 'info %', r; end if;
  if pg_temp.err(format('select public.ny_letter_send(%L, %L, false)', code, repeat('x', 501))) <> 'ny:long' then raise exception 'long'; end if;
  if pg_temp.err(format('select public.ny_letter_send(%L, %L, false)', code, 'mana t.me/kanal')) <> 'ny:blocked' then raise exception 'link'; end if;
  if pg_temp.err(format('select public.ny_letter_send(%L, %L, false)', code, 'karta 8600 1234 5678 9012')) <> 'ny:blocked' then raise exception 'card'; end if;
  if ((public.ny_letter_send(code, repeat('y', 500), true, 2))->>'count')::int <> 1 then raise exception 'send'; end if;
  if pg_temp.err(format('select public.ny_letter_send(%L, %L, false)', code, 'yana')) <> 'ny:once' then raise exception 'once'; end if;
  if not ((public.ny_box_info(code))->>'wrote')::boolean then raise exception 'wrote'; end if;
  if pg_temp.err('select public.ny_box_info(''ZZZZZZZZ'')') <> 'ny:notfound' then raise exception 'notfound'; end if;
  perform pg_temp.who(c); perform public.ny_letter_send(code, 'Omad!', false); perform public.ny_letter_send(code2, 'Senga ham!', false); -- another box is free
  update public.profiles set muted_until = now() + interval '1 day' where id = d; perform pg_temp.who(d);
  if pg_temp.err(format('select public.ny_letter_send(%L, %L, false)', code, 'salom')) <> 'ny:restricted' then raise exception 'muted'; end if;
  -- sealed: the count, never the text; and nobody is messaged early
  perform pg_temp.who(a); r := public.ny_box(); if r->>'letters' is not null or (r->>'count')::int <> 2 or r::text like '%Omad%' then raise exception 'sealed %', r; end if;
  if public.ny_notify_tick() <> 'early' or exists (select 1 from public.ny_notify_claim(10)) then raise exception 'early'; end if;
  if has_table_privilege('authenticated', 'public.ny_letters', 'select') or has_function_privilege('authenticated', 'public._ny_box(uuid, boolean)', 'execute')
     or has_function_privilege('anon', 'public.ny_box()', 'execute') or has_function_privilege('authenticated', 'public.ny_notify_claim(int)', 'execute') then raise exception 'privileges'; end if;
  -- 23:59
  execute 'create or replace function public.ny_opens_at() returns timestamptz language sql immutable as $f$ select ' || quote_literal(now() - interval '1 minute') || '::timestamptz $f$';
  r := public.ny_box(); if json_array_length(r->'letters') <> 2 or r->'letters'->0->>'from' is not null or r->'letters'->1->>'from' <> 'ny_c' or (r->'letters'->0->>'style')::int <> 2 then raise exception 'open %', r; end if;
  perform public.ny_letter_report((r->'letters'->0->>'id')::bigint); if ((public.ny_box())->>'count')::int <> 1 then raise exception 'report'; end if;
  if pg_temp.err(format('select public.ny_letter_send(%L, %L, false)', code2, 'kech')) <> 'ny:closed' then raise exception 'closed'; end if;
  select count(*) into n from public.ny_notify_claim(10); if n <> 2 then raise exception 'claim %', n; end if;
  if exists (select 1 from public.ny_notify_claim(10)) then raise exception 'claimed twice'; end if;
  perform public.ny_notify_done(a, true); perform public.ny_notify_done(b, false, 'Forbidden: bot was blocked');
  update public.ny_boxes set notify_claimed_at = now() - interval '5 minutes'; if public._ny_pending() <> 0 or public.ny_notify_tick() <> 'idle' then raise exception 'pending'; end if;
  update public.ny_boxes set notify_error = null where owner = b; select count(*) into n from public.ny_notify_claim(10); if n <> 1 then raise exception 'retry %', n; end if;
  raise notice 'NEW YEAR BOX: ALL OK';
end $$;
rollback;

-- run after all migrations: a reported letter stays in the box; one hidden before 0096 is back
\set ON_ERROR_STOP 1
begin;
do $$
declare a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); c uuid := gen_random_uuid(); r json; first_at timestamptz; bid bigint;
begin
  insert into auth.users (id, email, raw_user_meta_data) select u, n || '@nyr', json_build_object('username', n)::jsonb from (values (a, 'nyr_a'), (b, 'nyr_b'), (c, 'nyr_c')) v(u, n);
  insert into public.ny_boxes (owner, name, code) values (a, 'nyr_a', 'NYRTEST2');
  insert into public.ny_letters (owner, author, author_name, anon, body, reported_at) values (a, b, 'nyr_b', false, 'Omad!', now() - interval '1 hour'), (a, c, 'nyr_c', true, 'Baxt!', null);
  execute 'create or replace function public.ny_opens_at() returns timestamptz language sql immutable as $f$ select ' || quote_literal(now() - interval '1 minute') || '::timestamptz $f$';
  perform set_config('request.jwt.claim.sub', a::text, true);
  r := public.ny_box();
  if (r->>'count')::int <> 2 or json_array_length(r->'letters') <> 2 or not (r->'letters'->0->>'rep')::boolean or (r->'letters'->1->>'rep')::boolean or r->'letters'->1->>'from' is not null then raise exception 'restored %', r; end if;
  bid := (r->'letters'->1->>'id')::bigint; perform public.ny_letter_report(bid);
  r := public.ny_box(); if json_array_length(r->'letters') <> 2 or not (r->'letters'->1->>'rep')::boolean then raise exception 'kept %', r; end if;
  if (public.ny_box_info('NYRTEST2')->>'count')::int <> 2 then raise exception 'info'; end if;
  -- somebody else can neither report nor see it
  select reported_at into first_at from public.ny_letters where id = bid;
  update public.ny_letters set reported_at = null where id = bid; perform set_config('request.jwt.claim.sub', b::text, true); perform public.ny_letter_report(bid);
  if first_at is null or (select reported_at from public.ny_letters where id = bid) is not null or (public.ny_box())->>'code' is not null then raise exception 'owner only'; end if;
  if has_function_privilege('authenticated', 'public._ny_box(uuid, boolean)', 'execute') or has_function_privilege('anon', 'public._ny_info(uuid, text)', 'execute') then raise exception 'privileges'; end if;
  raise notice 'NEW YEAR REPORT KEEP: ALL OK';
end $$;
rollback;

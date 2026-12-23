\set ON_ERROR_STOP 1
begin;
create function pg_temp.play(a uuid, b uuid, ra int, rb int, res text, mv int, why text default 'no-moves') returns int[] language plpgsql as $$
declare mid uuid; x int; y int; begin
  delete from public.matches where a in (white_id, black_id);
  update public.profiles set rating = ra where id = a; update public.profiles set rating = rb where id = b;
  insert into public.matches (white_id, black_id, status, rated, started_at, move_count) values (a, b, 'active', true, now(), mv) returning id into mid;
  update public.matches set status = 'finished', result = res, result_reason = why, ended_at = now() where id = mid;
  perform public.apply_match_result(mid); perform public.apply_match_result(mid);
  select rating into x from public.profiles where id = a; select rating into y from public.profiles where id = b;
  if exists (select 1 from public.matches where id = mid and (white_delta <> x - ra or black_delta <> y - rb)) then raise exception 'shown delta differs'; end if;
  return array[x - ra, y - rb]; end $$;
do $$
declare a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); r int[]; i int;
begin
  insert into auth.users (id, email, raw_user_meta_data) values (a, 'a@t', '{"username":"fl_a"}'), (b, 'b@t', '{"username":"fl_b"}');
  r := pg_temp.play(a, b, 1500, 100, 'white', 30); raise notice 'white beats 100: %', r; if r <> array[10, 0] then raise exception 'x1'; end if;
  r := pg_temp.play(a, b, 100, 1500, 'black', 30); raise notice 'black beats 100: %', r; if r <> array[0, 10] then raise exception 'x2'; end if;
  r := pg_temp.play(a, b, 1500, 105, 'white', 30); raise notice 'white beats 105: %', r; if r <> array[10, -3] then raise exception 'x3'; end if;
  r := pg_temp.play(a, b, 100, 100, 'white', 30); raise notice '100 beats 100: %', r; if r <> array[10, 0] then raise exception 'x4'; end if;
  r := pg_temp.play(a, b, 1500, 100, 'draw', 30); raise notice 'draw: %', r; if r <> array[0, 0] then raise exception 'x5'; end if;
  r := pg_temp.play(a, b, 1500, 100, 'white', 6); raise notice 'short: %', r; if r <> array[0, 0] then raise exception 'x6'; end if;
  r := pg_temp.play(a, b, 1500, 100, 'white', 6, 'resign'); raise notice 'early quit: %', r; if r <> array[0, 0] then raise exception 'x7'; end if;
  for i in 1 .. 100 loop
    r := pg_temp.play(a, b, 1500, 1400, case when i % 2 = 0 then 'white' else 'black' end, 30);
    if r[1] <> -r[2] or abs(r[1]) not between 10 and 25 then raise exception 'normal game changed: %', r; end if;
  end loop;
  raise notice 'ALL OK';
end $$;
rollback;

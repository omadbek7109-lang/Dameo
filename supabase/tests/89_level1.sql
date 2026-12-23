-- run after all migrations: Level 1 wins x1.5, losses half, the opponent unchanged
\set ON_ERROR_STOP 1
begin;
create function pg_temp.mk(n text, r int) returns uuid language plpgsql as $$
declare u uuid := gen_random_uuid(); begin
  insert into auth.users (id, email, raw_user_meta_data) values (u, n || '@l1', json_build_object('username', n)::jsonb);
  update public.profiles set rating = r where id = u; return u; end $$;
create function pg_temp.play(wr int, br int, res text, mc int, i int) returns int[] language plpgsql as $$
declare w uuid := pg_temp.mk('w' || i, wr); b uuid := pg_temp.mk('b' || i, br); m uuid; x public.matches; r1 int; r2 int; begin
  insert into public.matches (white_id, black_id, status, rated, result, result_reason, move_count, ended_at) values (w, b, 'finished', true, res, case when mc < 12 then 'resign' else 'no-moves' end, mc, now()) returning id into m;
  perform public.apply_match_result(m); select * into x from public.matches where id = m;
  select rating into r1 from public.profiles where id = w; select rating into r2 from public.profiles where id = b;
  if r1 <> wr + x.white_delta or r2 <> br + x.black_delta then raise exception 'mismatch'; end if;
  return array[x.white_delta, x.black_delta]; end $$;
do $$
declare i int; d int[]; n int := 0;
begin
  for i in 1 .. 40 loop
    n := n + 1; d := pg_temp.play(1200, 5000, 'white', 40, n); if d[1] not between 15 and 38 or d[2] not between -25 and -10 or d[1] <> -d[2] + (1 - d[2]) / 2 then raise exception 'w win %', d; end if;
    n := n + 1; d := pg_temp.play(5000, 1200, 'black', 40, n); if d[2] not between 15 and 38 or d[1] not between -25 and -10 then raise exception 'b win %', d; end if;
    n := n + 1; d := pg_temp.play(1200, 5000, 'black', 40, n); if d[1] not between -13 and -5 or d[2] not between 10 and 25 then raise exception 'w loss %', d; end if;
    n := n + 1; d := pg_temp.play(5000, 1299, 'white', 40, n); if d[2] not between -13 and -5 or d[1] not between 10 and 25 then raise exception 'b loss %', d; end if;
    n := n + 1; d := pg_temp.play(1300, 1300, 'white', 40, n); if d[1] <> -d[2] or d[1] not between 10 and 25 then raise exception 'level 2 %', d; end if;
    n := n + 1; d := pg_temp.play(1200, 1250, 'draw', 40, n); if d <> array[0, 0] then raise exception 'draw %', d; end if;
    n := n + 1; d := pg_temp.play(1200, 1500, 'black', 3, n); if d[1] not between -25 and -10 or d[2] <> 0 then raise exception 'early quit %', d; end if;
  end loop;
  raise notice 'level 1: ok';
end $$;
rollback;

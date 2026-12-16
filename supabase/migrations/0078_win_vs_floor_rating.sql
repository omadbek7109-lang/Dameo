-- DAMEO 0078 (Dec 17, 2026): beating a player at the rating floor (100) gives at least +10.
-- Before: the winner got only what the loser could still lose, so a win against a player with 100 gave 0.
-- Now: the winner gets at least 10 (a normal 10–25 when the loser has enough); the loser still never drops below 100.
-- Unchanged: games under 12 moves (0), early quit (winner gets nothing), 5 rated games a day with one opponent, draws,
-- games against virtual players, Rating Booster (added on top). Past games are not recalculated.
-- The function on the server is patched in place, so anything else in it stays; if it isn't the expected one, nothing changes.
do $$
declare src text := pg_get_functiondef('public.apply_match_result(uuid)'::regprocedure); a text; b text;
begin
  if position('0078' in src) > 0 then raise notice '0078 already applied'; return; end if;
  a := E'  wd := d;\n';
  b := E'    if bd > 0 and m.result = ''black'' then';
  if (length(src) - length(replace(src, a, ''))) <> length(a) or (length(src) - length(replace(src, b, ''))) <> length(b) then
    raise exception 'apply_match_result is not the expected version';
  end if;
  src := replace(src, a, a || E'  if note is null and m.result = ''white'' and b.id is not null then wd := greatest(wd, 10); end if;   -- 0078: a win against a player at the floor (100) still gives 10\n');
  src := replace(src, b, E'    if note is null and m.result = ''black'' then bd := greatest(bd, 10); end if;   -- 0078\n' || b);
  execute src;
end $$;

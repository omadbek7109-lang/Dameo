-- DAMEO 0089 (Dec 23, 2026): Level 1 -> 2 is easier. For a player on Level 1 (rating under 1300), against anyone:
--   * a win gives 1.5x the points (10-25 -> 15-38), a loss costs half (10-25 -> 5-13).
-- The opponent's points do not change. Level 2 keeps half losses against virtual players only (0084). Leaving before move 12
-- still costs the full points. Past games and ratings are not touched. Patched in place, re-runnable.
do $$
declare src text := pg_get_functiondef('public.apply_match_result(uuid)'::regprocedure);
        a text := 'if wd < 0 and m.virtual_id is not null and w.rating < 1400 then'; b text := E'    bd := -d;\n    if note is null and m.result = ''black''';
begin
  if position('0089' in src) > 0 then return; end if;
  if (length(src) - length(replace(src, a, ''))) <> length(a) or (length(src) - length(replace(src, b, ''))) <> length(b) then
    raise exception 'apply_match_result is not the expected version';
  end if;
  src := replace(src, a, E'if wd > 0 and m.result = ''white'' and w.rating < 1300 then wd := wd + (wd + 1) / 2; end if;   -- 0089: Level 1: a win x1.5\n  if wd < 0 and (w.rating < 1300 or (m.virtual_id is not null and w.rating < 1400)) then');
  src := replace(src, b, E'    bd := -d;\n    if bd > 0 and m.result = ''black'' and b.rating < 1300 then bd := bd + (bd + 1) / 2; end if;   -- 0089\n    if bd < 0 and b.rating < 1300 then bd := -((1 - bd) / 2); end if;\n    if note is null and m.result = ''black''');
  execute src;
end $$;

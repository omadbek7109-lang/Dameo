-- DAMEO 0074 (Dec 12, 2026): a late opponent's move must not eat the 30 s per move.
-- Report: "I thought only 10-15 s and lost on '30 s without a move'". The opponent's move sometimes reached the screen
-- late (lost on the live connection; the app re-read only after 20 s). The app now re-reads after ~4 s on the
-- opponent's turn, and the server gives back up to 10 s (was 3 s) of the gap between the start of the turn and the
-- moment the move appeared on the player's screen. A player who really left is flagged at most ~7 s later than before.
create or replace function public._lag_comp_max_ms() returns int
language sql immutable set search_path = public as $$ select 10000 $$;
revoke all on function public._lag_comp_max_ms() from public, anon, authenticated;

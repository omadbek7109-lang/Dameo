-- DAMEO 0093 (Dec 26, 2026): three new Event modes — Ikki Tanlov (choice), Taqdir G'ildiragi (wheel), Sirli mina (mine).
-- Every server check (event_enter, event_room_create, Arena chat invites, table checks) asks _ticket_cost, so only this
-- list changes: 2 tickets each. The old modes keep their prices. Needed BEFORE the site update; safe to run twice.
create or replace function public._ticket_cost(p_mode text) returns int
language sql immutable set search_path = public as $$
  select case p_mode when 'kings' then 1 when 'reverse' then 1 when 'quiz' then 2 when 'bomb' then 2 when 'fog' then 2
                     when 'trivia' then 5 when 'choice' then 2 when 'wheel' then 2 when 'mine' then 2 end
$$;

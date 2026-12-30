-- DAMEO 0095 (Dec 30, 2026): "2026-yil yakuni" — a player's own year in numbers for the recap page (#/yil).
-- Read-only: one new function that answers only about the signed-in player. No table, coin, rating or game is touched.
-- Counted games: finished games against people and virtual players that got past the first move (practice bots are not).
-- The year ends at 00:00 on 1 January 2027, Tashkent. Safe to run twice.
create or replace function public._year_recap(p_uid uuid) returns json
language sql stable security definer set search_path = public as $$
  with bounds as (select timestamptz '2027-01-01 00:00:00+05' as till),
  g as (
    select m.id, m.black_id is not null as human,
           case when m.white_id = p_uid then m.black_id else m.white_id end as opp,
           case when m.result = 'draw' then 0 when (m.result = 'white') = (m.white_id = p_uid) then 1 else -1 end as res,
           coalesce(m.move_count, 0) as plies,
           coalesce(m.started_at, m.created_at) as at,
           -- a forgotten game must not make somebody "play" for days
           least(greatest(extract(epoch from m.ended_at - coalesce(m.started_at, m.created_at)), 0), 1800) as secs
      from public.matches m, bounds
     where p_uid in (m.white_id, m.black_id) and m.status = 'finished' and (m.black_id is not null or m.virtual_id is not null)
       and coalesce(m.move_count, 0) >= 2 and m.created_at < bounds.till
  ),
  hours as (
    select case when h between 5 and 10 then 'morning' when h between 11 and 16 then 'day' when h between 17 and 21 then 'evening' else 'night' end as part, count(*) as n
      from (select extract(hour from at at time zone 'Asia/Tashkent')::int as h from g) x group by 1
  ),
  rival as (
    select opp, count(*) as n, count(*) filter (where res = 1) as w, count(*) filter (where res = -1) as l
      from g where human group by opp having count(*) >= 2 order by n desc, max(at) desc limit 1
  ),
  me as (select * from public.profiles where id = p_uid)
  select json_build_object(
    'name', me.username, 'rating', me.rating, 'since', me.created_at,
    'legend', exists (select 1 from public.prestige where user_id = p_uid),
    'games', (select count(*) from g), 'wins', (select count(*) from g where res = 1),
    'losses', (select count(*) from g where res = -1), 'draws', (select count(*) from g where res = 0),
    'moves', (select coalesce(sum((plies + 1) / 2), 0) from g),
    'minutes', (select coalesce(round(sum(secs) / 60), 0)::int from g),
    'days', (select count(distinct (at at time zone 'Asia/Tashkent')::date) from g),
    'opponents', (select count(distinct opp) from g where human),
    'part', (select part from hours order by n desc, part limit 1),
    'streak', me.best_streak,
    -- achievements for the card: the most wins in one day, different people beaten, first places of the day and of the Event week
    'best_day', (select coalesce(max(n), 0) from (select count(*) as n from g where res = 1 group by (at at time zone 'Asia/Tashkent')::date) d),
    'beaten', (select count(distinct opp) from g where human and res = 1),
    'day_firsts', (select count(*) from public.daily_winners w where w.user_id = p_uid and w.day < date '2027-01-01'),
    'week_firsts', (select count(*) from public.event_week_winners w where w.user_id = p_uid and w.week < date '2027-01-01'),
    'peak', greatest(me.rating, (select max(h.rating) from public.rating_history h, bounds where h.user_id = p_uid and h.created_at < bounds.till)),
    'events', (select count(*) from public.event_entries e, bounds where e.user_id = p_uid and e.created_at < bounds.till),
    'friends', (select count(*) from public.referrals r, bounds where r.inviter_id = p_uid and r.created_at < bounds.till),
    'rival', (select json_build_object('name', p.username, 'games', r.n, 'wins', r.w, 'losses', r.l) from rival r join public.profiles p on p.id = r.opp)
  ) from me;
$$;
revoke all on function public._year_recap(uuid) from public, anon, authenticated;
grant execute on function public._year_recap(uuid) to service_role; -- the message to a friend (newyear-notify, action "year")

create or replace function public.year_recap() returns json
language sql stable security definer set search_path = public as $$ select public._year_recap(auth.uid()) $$;
revoke all on function public.year_recap() from public, anon;
grant execute on function public.year_recap() to authenticated;
notify pgrst, 'reload schema';

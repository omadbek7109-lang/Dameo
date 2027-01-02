-- DAMEO 0101 (Jan 2, 2027): the owner (super admin) may play Event games but is never in their weekly rating.
-- Same function as in 0094 plus one condition. The table, the places, "TOP" and the week's winner (gift and "Hafta qiroli")
-- are all taken from it, so the others move up. Results are still written down; nobody's points change. Safe to run twice.
create or replace function public._event_board(p_week date)
returns table (user_id uuid, points int, wins int, games int, reached_at timestamptz, rank int)
language sql stable security definer set search_path = public as $$
  select x.user_id, x.points, x.wins, x.games, x.reached_at,
         (row_number() over (order by x.points desc, x.reached_at, x.user_id))::int
    from (select r.user_id, sum(r.points)::int as points, (count(*) filter (where r.result = 'win' and r.points > 0))::int as wins,
                 count(*)::int as games, max(r.created_at) filter (where r.points > 0) as reached_at
            from public.event_results r where r.week = p_week group by r.user_id having sum(r.points) > 0) x
   where not public._is_banned(x.user_id) and not exists (select 1 from public.chat_long_users m where m.user_id = x.user_id)
     and public.admin_role_of(x.user_id) is distinct from 'super_admin'
$$;
revoke all on function public._event_board(date) from public, anon, authenticated;
notify pgrst, 'reload schema';

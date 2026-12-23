-- DAMEO 0087 (Dec 23, 2026): the rule of 0084 also covers the "searching now" list. Quick match already kept top players
-- away from Levels 1-5, but a top player could still pick beginners from the list with "Taklif" and collect rating.
--  * _level_gap(a, b): one is a top player (top 30 by rating, at least 2000, or an Afsona), the other is under 1700.
--  * lobby(): such players don't see each other. send_challenge(): refused ('level gap'), either way.
--  * Rooms with a code (not rated) stay open to everyone. Running games, ratings and coins are not touched. Re-runnable.

create or replace function public._top_player(p_uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.prestige pr where pr.user_id = p_uid)
      or coalesce((select p.rating from public.profiles p where p.id = p_uid), 0) >= greatest(2000, coalesce(
           (select t.rating from public.profiles t where not exists (select 1 from public.prestige pr where pr.user_id = t.id)
             order by t.rating desc offset 29 limit 1), 2000));
$$;
create or replace function public._level_gap(p_a uuid, p_b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case when a.rating < 1700 and b.rating >= 1700 then public._top_player(p_b)
              when b.rating < 1700 and a.rating >= 1700 then public._top_player(p_a)
              else false end
    from public.profiles a, public.profiles b where a.id = p_a and b.id = p_b;
$$;
revoke all on function public._top_player(uuid), public._level_gap(uuid, uuid) from public, anon, authenticated;

create or replace function public.send_challenge(p_to uuid) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); c public.challenges; tc int;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_to = uid then raise exception 'cannot challenge yourself'; end if;
  if not exists (select 1 from public.profiles where id = p_to and last_seen > now() - interval '2 minutes') then
    raise exception 'player offline';
  end if;
  if exists (select 1 from public.challenges where from_id = uid and created_at > now() - interval '3 seconds') then
    raise exception 'too many challenges';
  end if;
  if public._level_gap(uid, p_to) then raise exception 'level gap'; end if;   -- 0087
  select q.time_control into tc from public.matchmaking_queue q where q.user_id = p_to;
  if tc is null or tc not in (180, 300, 480) then tc := 180; end if;
  update public.challenges set status = 'cancelled', responded_at = now() where from_id = uid and status = 'pending';
  insert into public.challenges (from_id, to_id, time_control) values (uid, p_to, tc) returning * into c;
  return json_build_object('challenge_id', c.id, 'time_control', tc);
end $$;

create or replace function public.lobby()
returns table (id uuid, username text, avatar text, rating int, waiting_seconds int, time_control int)
language sql stable security definer set search_path = public as $$
  select p.id, p.username, p.avatar, p.rating, greatest(0, extract(epoch from (now() - q.created_at)))::int, q.time_control
  from public.matchmaking_queue q join public.profiles p on p.id = q.user_id
  where q.last_seen > now() - interval '15 seconds' and q.user_id <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid)
    and not coalesce(public._level_gap(auth.uid(), q.user_id), false)
  order by q.created_at limit 30;
$$;
notify pgrst, 'reload schema';

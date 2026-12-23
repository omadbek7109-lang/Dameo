-- DAMEO 0088 (Dec 23, 2026): owner's decision — "Taklif" stays open to everyone, the invited player decides himself.
-- Takes back 0087: lobby() and send_challenge() are again as in 0083. Quick match keeps the rule of 0084 (top players are
-- not paired with Levels 1-5). Works whether 0087 was installed or not. Re-runnable.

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
  order by q.created_at limit 30;
$$;

drop function if exists public._level_gap(uuid, uuid);
drop function if exists public._top_player(uuid);
notify pgrst, 'reload schema';

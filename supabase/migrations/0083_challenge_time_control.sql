-- DAMEO 0083 (Dec 22, 2026): a lobby challenge ("Taklif") plays with the time the challenged player is searching with.
-- Before: respond_challenge always started a 3-minute game, even when the player had picked 5 or 8 minutes.
--  * send_challenge stores the target's chosen time on the challenge; respond_challenge starts the clocks with it.
--  * lobby() and incoming_challenges() also return time_control, so both players see the minutes before they agree.
--  * Old app versions keep working (same arguments, only an extra column). Running games, ratings and coins are not touched.

alter table public.challenges add column if not exists time_control int not null default 180;
alter table public.challenges drop constraint if exists challenges_time_control_check;
alter table public.challenges add constraint challenges_time_control_check check (time_control in (180, 300, 480));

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

-- same as 0008, the clocks come from the challenge
create or replace function public.respond_challenge(p_id uuid, p_accept boolean) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); c public.challenges; m public.matches; flip boolean;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select * into c from public.challenges where id = p_id and to_id = uid for update;
  if not found then raise exception 'challenge not found'; end if;
  if c.status <> 'pending' then raise exception 'challenge %', c.status; end if;
  if c.created_at < now() - interval '60 seconds' then
    update public.challenges set status = 'cancelled', responded_at = now() where id = c.id;
    raise exception 'challenge expired';
  end if;
  if not p_accept then
    update public.challenges set status = 'declined', responded_at = now() where id = c.id;
    return json_build_object('match_id', null);
  end if;
  flip := random() < 0.5;
  insert into public.matches (white_id, black_id, status, rated, started_at, time_control, white_ms, black_ms, turn_started_at)
  values (case when flip then c.from_id else uid end, case when flip then uid else c.from_id end, 'active', true, now(),
          c.time_control, c.time_control * 1000, c.time_control * 1000, now())
  returning * into m;
  update public.challenges set status = 'accepted', responded_at = now(), match_id = m.id where id = c.id;
  update public.matchmaking_queue set last_seen = '-infinity' where user_id in (uid, c.from_id);
  update public.challenges set status = 'cancelled', responded_at = now()
   where status = 'pending' and id <> c.id and (from_id in (uid, c.from_id) or to_id in (uid, c.from_id));
  return json_build_object('match_id', m.id);
end $$;

-- a new result column needs drop + create
drop function if exists public.lobby();
create function public.lobby()
returns table (id uuid, username text, avatar text, rating int, waiting_seconds int, time_control int)
language sql stable security definer set search_path = public as $$
  select p.id, p.username, p.avatar, p.rating, greatest(0, extract(epoch from (now() - q.created_at)))::int, q.time_control
  from public.matchmaking_queue q join public.profiles p on p.id = q.user_id
  where q.last_seen > now() - interval '15 seconds' and q.user_id <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid)
  order by q.created_at limit 30;
$$;

drop function if exists public.incoming_challenges();
create function public.incoming_challenges()
returns table (id uuid, from_id uuid, username text, avatar text, rating int, created_at timestamptz, time_control int)
language sql stable security definer set search_path = public as $$
  select c.id, c.from_id, p.username, p.avatar, p.rating, c.created_at, c.time_control
  from public.challenges c join public.profiles p on p.id = c.from_id
  where c.to_id = auth.uid() and c.status = 'pending' and c.created_at > now() - interval '60 seconds'
  order by c.created_at desc limit 5;
$$;

revoke execute on function public.lobby(), public.incoming_challenges() from public, anon;
grant execute on function public.lobby(), public.incoming_challenges() to authenticated;
notify pgrst, 'reload schema';

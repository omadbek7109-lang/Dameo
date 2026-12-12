-- DAMEO 0073 (Dec 12, 2026): Event rooms work even when the live (Realtime) connection does not.
-- The two phones now also pass their room messages (hello, moves, quiz answers, bombs…) through the database:
-- each sends with event_room_relay_send and reads with event_room_relay_poll (about once a second). Realtime is still
-- used when it works; the app drops the copies. Only the room's host and the player who asked to join can use it.
-- event_room_pending lets the app ask "did anyone enter my code?" without Realtime, for the app-wide window.

create table if not exists public.event_room_msgs (
  id         bigint generated always as identity primary key,
  code       text not null,
  sender     text not null,
  kind       text not null,
  payload    jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists event_room_msgs_code_idx on public.event_room_msgs (code, id);
alter table public.event_room_msgs enable row level security;
revoke all on public.event_room_msgs from anon, authenticated;

create or replace function public._evroom_member(p_code text, p_uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.event_rooms r where r.code = p_code and p_uid in (r.host_id, r.guest_id)
                   and r.created_at > now() - interval '3 hours')
$$;

create or replace function public.event_room_relay_send(p_code text, p_sender text, p_kind text, p_payload jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); c text := upper(btrim(coalesce(p_code, ''))); nid bigint;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_kind is null or p_kind !~ '^[a-z]{2,12}$' or p_sender is null or length(p_sender) > 24 then return null; end if;
  if pg_column_size(p_payload) > 4000 then return null; end if;
  if not public._evroom_member(c, uid) then return null; end if;
  insert into public.event_room_msgs (code, sender, kind, payload) values (c, p_sender, p_kind, coalesce(p_payload, '{}'::jsonb))
  returning id into nid;
  if random() < 0.02 then delete from public.event_room_msgs where created_at < now() - interval '1 day'; end if;
  return nid;
end $$;

create or replace function public.event_room_relay_poll(p_code text, p_after bigint) returns json
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid(); c text := upper(btrim(coalesce(p_code, '')));
begin
  if uid is null or not public._evroom_member(c, uid) then return '[]'::json; end if;
  return coalesce((select json_agg(json_build_object('id', m.id, 'sender', m.sender, 'kind', m.kind, 'payload', m.payload) order by m.id)
    from (select * from public.event_room_msgs
           where code = c and id > coalesce(p_after, 0) and created_at > now() - interval '3 hours'
           order by id limit 100) m), '[]'::json);
end $$;

-- the host's rooms that someone asked to join in the last minute (for the app-wide "Boshlash / Rad etish" window)
create or replace function public.event_room_pending() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object('kind', 'request', 'code', r.code, 'mode', r.mode,
           'name', p.username, 'avatar', p.avatar, 'rating', p.rating) order by r.requested_at desc), '[]'::json)
    from public.event_rooms r join public.profiles p on p.id = r.guest_id
   where r.host_id = auth.uid() and r.status = 'requested' and r.requested_at > now() - interval '60 seconds'
     and public._evroom_live(r)
$$;

revoke all on function public._evroom_member(text, uuid), public.event_room_relay_send(text, text, text, jsonb),
  public.event_room_relay_poll(text, bigint), public.event_room_pending() from public, anon, authenticated;
grant execute on function public.event_room_relay_send(text, text, text, jsonb), public.event_room_relay_poll(text, bigint),
  public.event_room_pending() to authenticated;

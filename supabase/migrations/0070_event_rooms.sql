-- DAMEO 0070 (Dec 12, 2026): Event rooms live on the server too (owner's flow).
--  * A room (5-letter code) is made by the server: it stays open 3 minutes; nobody pays for a room that never starts.
--  * Someone enters the code (or taps "Kirish" on the Arena chat invite): the host is asked wherever he is in the app
--    (a window with the mode picture: Boshlash / Rad etish) — on the room screen itself it starts by itself.
--    If the host is not in the app, the bot writes to him (once per request).
--  * The game itself still runs over Realtime broadcast between the two phones (services/eventRoom.ts);
--    each player's tickets are taken when the first move is made (event_enter with the room pass).
--  * Arena chat invites show whether the room is still open.

create table if not exists public.event_rooms (
  code         text primary key check (code ~ '^[A-Z2-9]{5}$'),
  host_id      uuid not null references public.profiles(id) on delete cascade,
  mode         text not null check (public._ticket_cost(mode) is not null),
  status       text not null default 'open' check (status in ('open', 'requested', 'accepted', 'started', 'cancelled')),
  guest_id     uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null default now() + interval '3 minutes',
  requested_at timestamptz,
  started_at   timestamptz,
  notified_at  timestamptz
);
create index if not exists event_rooms_host_idx on public.event_rooms (host_id, created_at desc);
alter table public.event_rooms enable row level security;
revoke all on public.event_rooms from anon, authenticated;

-- a room can still be joined: not started/cancelled and not past its 3 minutes
create or replace function public._evroom_live(r public.event_rooms) returns boolean
language sql stable set search_path = public as $$
  select r.status in ('open', 'requested', 'accepted') and r.expires_at > now()
$$;

create or replace function public.event_room_create(p_mode text) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); c int := public._ticket_cost(p_mode); n int; code text; tries int := 0;
        abc text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; r public.event_rooms;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if public._is_banned(uid) then return json_build_object('ok', false, 'error', 'restricted'); end if;
  if c is null then return json_build_object('ok', false, 'error', 'mode'); end if;
  n := public._tickets_add(uid, 0);
  if n < c then return json_build_object('ok', false, 'error', 'no_tickets', 'need', c, 'tickets', n); end if;
  if (select count(*) from public.event_rooms where host_id = uid and created_at > now() - interval '10 minutes') >= 15 then
    return json_build_object('ok', false, 'error', 'too_many');
  end if;
  -- one room at a time: the older open ones are closed
  update public.event_rooms set status = 'cancelled' where host_id = uid and status in ('open', 'requested', 'accepted');
  loop
    code := '';
    for i in 1..5 loop code := code || substr(abc, 1 + floor(random() * length(abc))::int, 1); end loop;
    begin
      insert into public.event_rooms (code, host_id, mode) values (code, uid, p_mode) returning * into r;
      exit;
    exception when unique_violation then
      tries := tries + 1;
      if tries > 20 then raise; end if;
    end;
  end loop;
  return json_build_object('ok', true, 'code', r.code, 'mode', r.mode, 'expires_at', (extract(epoch from r.expires_at) * 1000)::bigint);
end $$;

-- what a code is (for the guest before joining, and for the host coming back to his room)
create or replace function public.event_room_info(p_code text) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); r public.event_rooms;
begin
  select * into r from public.event_rooms where code = upper(btrim(coalesce(p_code, '')));
  if not found then return json_build_object('ok', false, 'error', 'not_found'); end if;
  return json_build_object('ok', true, 'code', r.code, 'mode', r.mode, 'live', public._evroom_live(r), 'status', r.status,
    'mine', r.host_id = uid, 'host_name', (select username from public.profiles where id = r.host_id),
    'expires_at', (extract(epoch from r.expires_at) * 1000)::bigint, 'cost', public._ticket_cost(r.mode));
end $$;

-- a player asks to play in a room (code typed in, or "Kirish" on a chat invite). The host is told on his private topic.
create or replace function public.event_room_join(p_code text) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); r public.event_rooms; c int; n int; me public.profiles; host public.profiles;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if public._is_banned(uid) then return json_build_object('ok', false, 'error', 'restricted'); end if;
  select * into r from public.event_rooms where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return json_build_object('ok', false, 'error', 'not_found'); end if;
  if r.host_id = uid then return json_build_object('ok', false, 'error', 'own', 'mode', r.mode); end if;
  if not public._evroom_live(r) then return json_build_object('ok', false, 'error', 'closed'); end if;
  if r.status in ('requested', 'accepted') and r.guest_id is distinct from uid and r.requested_at > now() - interval '40 seconds' then
    return json_build_object('ok', false, 'error', 'busy');
  end if;
  c := public._ticket_cost(r.mode);
  n := public._tickets_add(uid, 0);
  if n < c then return json_build_object('ok', false, 'error', 'no_tickets', 'need', c, 'tickets', n, 'mode', r.mode); end if;
  update public.event_rooms set status = case when status = 'accepted' and guest_id = uid then 'accepted' else 'requested' end,
         guest_id = uid, requested_at = now() where code = r.code;
  select * into me from public.profiles where id = uid;
  select * into host from public.profiles where id = r.host_id;
  perform public._rt_emit(public._rt_user_topic(r.host_id), 'evroom',
    jsonb_build_object('kind', 'request', 'code', r.code, 'mode', r.mode, 'name', me.username, 'avatar', me.avatar, 'rating', me.rating));
  return json_build_object('ok', true, 'code', r.code, 'mode', r.mode, 'host_name', host.username,
    'expires_at', (extract(epoch from r.expires_at) * 1000)::bigint,
    -- the host has not been in the app for a while: the app asks the server (Edge Function) to let the bot tell him
    'notify', host.last_seen is null or host.last_seen < now() - interval '45 seconds');
end $$;

-- the host answers: start (the guest is told to come in) or decline (the room stays open for others)
create or replace function public.event_room_answer(p_code text, p_accept boolean) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); r public.event_rooms;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select * into r from public.event_rooms where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found or r.host_id <> uid then return json_build_object('ok', false, 'error', 'not_found'); end if;
  if not public._evroom_live(r) then return json_build_object('ok', false, 'error', 'closed'); end if;
  if r.guest_id is null then return json_build_object('ok', false, 'error', 'no_guest'); end if;
  if p_accept then
    update public.event_rooms set status = 'accepted', expires_at = greatest(expires_at, now() + interval '90 seconds') where code = r.code;
    perform public._rt_emit(public._rt_user_topic(r.guest_id), 'evroom', jsonb_build_object('kind', 'accepted', 'code', r.code, 'mode', r.mode));
  else
    update public.event_rooms set status = 'open', guest_id = null, requested_at = null where code = r.code;
    perform public._rt_emit(public._rt_user_topic(r.guest_id), 'evroom', jsonb_build_object('kind', 'rejected', 'code', r.code, 'mode', r.mode));
  end if;
  return json_build_object('ok', true, 'mode', r.mode);
end $$;

-- the game began (either player calls it): the room closes, chat invites show it as taken
create or replace function public.event_room_started(p_code text) returns void
language sql security definer set search_path = public as $$
  update public.event_rooms set status = 'started', started_at = coalesce(started_at, now())
   where code = upper(btrim(coalesce(p_code, ''))) and auth.uid() in (host_id, guest_id) and status <> 'cancelled';
$$;

-- the host closes his room (left the room screen without a game, or made a new one)
create or replace function public.event_room_cancel(p_code text) returns void
language sql security definer set search_path = public as $$
  update public.event_rooms set status = 'cancelled'
   where code = upper(btrim(coalesce(p_code, ''))) and host_id = auth.uid() and status in ('open', 'requested', 'accepted');
$$;

-- for the Edge Function (service role): whom the bot should tell, once per request
create or replace function public.event_room_notify_info(p_guest uuid, p_code text) returns json
language plpgsql security definer set search_path = public as $$
declare r public.event_rooms; host public.profiles;
begin
  select * into r from public.event_rooms where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found or r.guest_id is distinct from p_guest or not public._evroom_live(r) then return json_build_object('ok', false); end if;
  if r.notified_at is not null and r.notified_at > now() - interval '60 seconds' then return json_build_object('ok', false); end if;
  select * into host from public.profiles where id = r.host_id;
  if host.tg_id is null then return json_build_object('ok', false); end if;
  update public.event_rooms set notified_at = now() where code = r.code;
  return json_build_object('ok', true, 'tg_id', host.tg_id, 'code', r.code, 'mode', r.mode,
    'guest', (select username from public.profiles where id = p_guest));
end $$;

/* ---------------------------------------------------------------- Arena chat: invites show if the room is open;
   a player can delete his own message */
create or replace function public._achat_row(p_id bigint) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('id', c.id, 'user_id', c.user_id, 'name', p.username, 'avatar', p.avatar, 'rating', p.rating,
    'body', c.body, 'at', (extract(epoch from c.created_at) * 1000)::bigint,
    'invite_code', c.invite_code, 'invite_mode', c.invite_mode,
    'invite_open', (select public._evroom_live(er) from public.event_rooms er where er.code = c.invite_code),
    'reply', (select json_build_object('name', rp.username, 'body', left(r.body, 80))
                from public.arena_chat_messages r join public.profiles rp on rp.id = r.user_id where r.id = c.reply_to and not r.hidden))
  from public.arena_chat_messages c join public.profiles p on p.id = c.user_id
  where c.id = p_id and not c.hidden
$$;
revoke all on function public._achat_row(bigint) from public, anon, authenticated;

create or replace function public.arena_chat_delete(p_id bigint) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  update public.arena_chat_messages set hidden = true where id = p_id and user_id = uid and not hidden;
  if not found then return json_build_object('ok', false); end if;
  perform public._rt_emit('achat', 'hide', jsonb_build_object('id', p_id));
  return json_build_object('ok', true);
end $$;

-- a room invite in the chat: when the room closes, everyone's chat greys the card out
create or replace function public._rt_event_rooms() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status and new.status in ('started', 'cancelled') then
    perform public._rt_emit('achat', 'room', jsonb_build_object('code', new.code, 'open', false));
  end if;
  return null;
end $$;
create or replace trigger rt_event_rooms after update on public.event_rooms for each row execute function public._rt_event_rooms();

revoke all on function public._evroom_live(public.event_rooms), public.event_room_create(text), public.event_room_info(text),
  public.event_room_join(text), public.event_room_answer(text, boolean), public.event_room_started(text), public.event_room_cancel(text),
  public.event_room_notify_info(uuid, text), public.arena_chat_delete(bigint), public._rt_event_rooms() from public, anon, authenticated;
grant execute on function public.event_room_create(text), public.event_room_info(text), public.event_room_join(text),
  public.event_room_answer(text, boolean), public.event_room_started(text), public.event_room_cancel(text),
  public.arena_chat_delete(bigint) to authenticated;
grant execute on function public.event_room_notify_info(uuid, text) to service_role;

-- DAMEO 0079 (Dec 17, 2026): chat inside online Event games.
-- The two players of a room write with event_room_chat; messages travel with the room's other messages (event_room_msgs,
-- read by event_room_relay_poll). Same guard as the match chat: banned / muted players and card numbers are refused,
-- at most 1 message a second and 20 a minute, no repeats, nothing between players who blocked each other.
-- The plain relay no longer accepts the kind 'chat', so the guard can't be skipped. Additive; no data is changed.

create or replace function public.event_room_chat(p_code text, p_kind text, p_body text) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); c text := upper(btrim(coalesce(p_code, ''))); r public.event_rooms; other uuid; b text; nid bigint;
begin
  if p_kind is null or p_kind not in ('text', 'emoji') then raise exception 'bad kind'; end if;
  b := public._chat_guard(uid, p_body, p_kind);
  select * into r from public.event_rooms where code = c;
  if not found or r.status <> 'started' or not public._evroom_member(c, uid) then raise exception 'chat closed'; end if;
  other := case when r.host_id = uid then r.guest_id else r.host_id end;
  if exists (select 1 from public.user_blocks where created_at > 'epoch'
               and ((blocker_id = uid and blocked_id = other) or (blocker_id = other and blocked_id = uid))) then
    raise exception 'chat closed';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('evchat:' || uid::text, 0));
  if exists (select 1 from public.event_room_msgs where code = c and kind = 'chat' and payload->>'uid' = uid::text and created_at > now() - interval '1 second')
     or (select count(*) from public.event_room_msgs where code = c and kind = 'chat' and payload->>'uid' = uid::text and created_at > now() - interval '1 minute') >= 20 then
    raise exception 'slow down';
  end if;
  if p_kind = 'text' and exists (select 1 from public.event_room_msgs where code = c and kind = 'chat' and payload->>'uid' = uid::text
                                    and payload->>'b' = b and created_at > now() - interval '20 seconds') then
    raise exception 'duplicate';
  end if;
  insert into public.event_room_msgs (code, sender, kind, payload)
    values (c, 'server', 'chat', jsonb_build_object('uid', uid, 'k', p_kind, 'b', b)) returning id into nid;
  return json_build_object('ok', true, 'id', nid);
end $$;
revoke all on function public.event_room_chat(text, text, text) from public, anon;
grant execute on function public.event_room_chat(text, text, text) to authenticated;

-- 0073 + one line: 'chat' only through event_room_chat
create or replace function public.event_room_relay_send(p_code text, p_sender text, p_kind text, p_payload jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); c text := upper(btrim(coalesce(p_code, ''))); nid bigint;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_kind is null or p_kind !~ '^[a-z]{2,12}$' or p_sender is null or length(p_sender) > 24 then return null; end if;
  if p_kind = 'chat' then return null; end if;
  if pg_column_size(p_payload) > 4000 then return null; end if;
  if not public._evroom_member(c, uid) then return null; end if;
  insert into public.event_room_msgs (code, sender, kind, payload) values (c, p_sender, p_kind, coalesce(p_payload, '{}'::jsonb))
  returning id into nid;
  if random() < 0.02 then delete from public.event_room_msgs where created_at < now() - interval '1 day'; end if;
  return nid;
end $$;

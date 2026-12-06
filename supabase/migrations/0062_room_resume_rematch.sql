-- DAMEO 0062 (Dec 7, 2026): friend games — come back to your room / game, and rematch that always works.
-- Report: "rematch doesn't work with a friend; after sending the invite link and leaving, you can't get back in".
-- 1) create_room: if I already have a waiting room from the last 2 hours, the same room (same code) is returned, so the
--    link I already sent keeps working when I come back and press "create" again.
-- 2) my_open_game(): my live game or my waiting room (both from the last 30 min) — the app offers to go back to it.
-- 3) match_offer_rematch: if the opponent has already offered a rematch, pressing "Revansh" accepts it (new game for
--    both) instead of sending a second offer. Before, both players pressing "Revansh" just waited for each other.
-- Additive: no data changes.

create or replace function public.create_room() returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); m public.matches;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select * into m from public.matches
   where white_id = uid and status = 'waiting' and black_id is null and code is not null and created_at > now() - interval '2 hours'
   order by created_at desc limit 1;
  if found then return json_build_object('match_id', m.id, 'code', m.code, 'reused', true); end if;
  insert into public.matches (white_id, code, status, rated) values (uid, public._new_code(), 'waiting', false) returning * into m;
  return json_build_object('match_id', m.id, 'code', m.code);
end $$;

create or replace function public.my_open_game() returns json
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid(); m public.matches;
begin
  if uid is null then return null; end if;
  select * into m from public.matches
   where status = 'active' and not coalesce(vs_bot, false) and uid in (white_id, black_id)
     and coalesce(started_at, created_at) > now() - interval '30 minutes'
   order by coalesce(started_at, created_at) desc limit 1;
  if found then return json_build_object('match_id', m.id, 'status', 'active'); end if;
  select * into m from public.matches
   where white_id = uid and status = 'waiting' and black_id is null and code is not null and created_at > now() - interval '30 minutes'
   order by created_at desc limit 1;
  if found then return json_build_object('match_id', m.id, 'status', 'waiting', 'code', m.code); end if;
  return null;
end $$;
revoke all on function public.my_open_game() from public, anon;
grant execute on function public.my_open_game() to authenticated;

create or replace function public.match_offer_rematch(p_match uuid) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); m public.matches; offer public.match_chat_messages;
begin
  select * into m from public.matches where id = p_match;
  if not found or m.black_id is null or m.vs_bot or uid not in (m.white_id, m.black_id) then raise exception 'match not found'; end if;
  if m.status <> 'finished' or m.ended_at < now() - interval '10 minutes' then raise exception 'not available'; end if;
  if exists (select 1 from public.match_chat_messages where match_id = p_match and kind = 'rematch_accept') then raise exception 'already accepted'; end if;
  -- the opponent already asked: accept it
  select * into offer from public.match_chat_messages where match_id = p_match and kind = 'rematch_offer' order by id desc limit 1;
  if found and offer.user_id <> uid
     and not exists (select 1 from public.match_chat_messages where match_id = p_match and id > offer.id and kind in ('rematch_accept', 'rematch_decline')) then
    return public.match_respond_rematch(p_match, true);
  end if;
  if exists (select 1 from public.match_chat_messages where match_id = p_match and user_id = uid and kind = 'rematch_offer' and created_at > now() - interval '20 seconds') then
    raise exception 'slow down';
  end if;
  insert into public.match_chat_messages (match_id, user_id, kind) values (p_match, uid, 'rematch_offer');
  return json_build_object('ok', true, 'match_id', null);
end $$;

-- DAMEO 0064 (Dec 9, 2026): friend rooms get a time choice — 3, 5 or 8 minutes (before: always 3).
-- create_room(p_time) stores the choice on the waiting room (an open room of mine from the last 2 h is reused, same
-- code, with the new time); join_room starts the clocks with it. Old app versions calling create_room() get 3 min.

drop function if exists public.create_room();
create or replace function public.create_room(p_time int default 180) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); m public.matches; tc int := coalesce(p_time, 180);
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if tc not in (180, 300, 480) then raise exception 'bad time control'; end if;
  select * into m from public.matches
   where white_id = uid and status = 'waiting' and black_id is null and code is not null and created_at > now() - interval '2 hours'
   order by created_at desc limit 1 for update;
  if found then
    update public.matches set time_control = tc where id = m.id;
    return json_build_object('match_id', m.id, 'code', m.code, 'time_control', tc, 'reused', true);
  end if;
  insert into public.matches (white_id, code, status, rated, time_control) values (uid, public._new_code(), 'waiting', false, tc) returning * into m;
  return json_build_object('match_id', m.id, 'code', m.code, 'time_control', tc);
end $$;
grant execute on function public.create_room(int) to authenticated;

create or replace function public.join_room(p_code text) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); m public.matches; tc int;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select * into m from public.matches where code = upper(trim(p_code)) and status = 'waiting' for update;
  if not found then raise exception 'room not found'; end if;
  if m.white_id = uid then raise exception 'cannot join your own room'; end if;
  tc := case when m.time_control in (180, 300, 480) then m.time_control else 180 end;
  update public.matches set black_id = uid, status = 'active', started_at = now(),
         time_control = tc, white_ms = tc * 1000, black_ms = tc * 1000, turn_started_at = now()
   where id = m.id;
  return json_build_object('match_id', m.id);
end $$;

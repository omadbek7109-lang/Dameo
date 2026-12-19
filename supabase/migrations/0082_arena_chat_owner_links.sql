-- DAMEO 0082 (Dec 20, 2026): the project owner (super admin) may send links and @usernames in the Arena chat.
-- Everyone else, moderators included, still cannot. All other rules (cards, slow mode, repeats, mute) are unchanged for all.
-- Same function as in 0069, only the link check differs. Safe to run twice; no data is touched.
create or replace function public.arena_chat_send(p_body text, p_reply bigint default null, p_code text default null, p_mode text default null) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); b text; last timestamptz; nid bigint; code text := upper(nullif(btrim(coalesce(p_code, '')), ''));
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  begin
    b := public._chat_guard(uid, p_body, 'text');
  exception when others then
    return json_build_object('ok', false, 'error',
      case when sqlerrm like '%card%' then 'card' when sqlerrm like '%muted%' then 'muted' when sqlerrm like '%restricted%' then 'restricted'
           when sqlerrm like '%length%' then 'length' else 'bad' end);
  end;
  if public.admin_role_of(uid) is distinct from 'super_admin' and b ~* '(https?://|www\.|t\.me/|telegram\.me|\m[a-z0-9-]+\.(uz|com|ru|net|org|me|io|app|xyz)\M|@[a-z0-9_]{4,})' then
    return json_build_object('ok', false, 'error', 'link');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('achat:' || uid::text, 0));
  select max(created_at) into last from public.arena_chat_messages where user_id = uid;
  if last > now() - interval '10 seconds' then
    return json_build_object('ok', false, 'error', 'slow', 'wait_ms', (extract(epoch from (last + interval '10 seconds' - now())) * 1000)::int);
  end if;
  if (select count(*) from public.arena_chat_messages where user_id = uid and created_at > now() - interval '10 minutes') >= 20 then
    return json_build_object('ok', false, 'error', 'slow', 'wait_ms', 60000);
  end if;
  if exists (select 1 from public.arena_chat_messages where user_id = uid and lower(body) = lower(b) and created_at > now() - interval '60 seconds') then
    return json_build_object('ok', false, 'error', 'duplicate');
  end if;
  if code is not null and (code !~ '^[A-Z2-9]{5}$' or public._ticket_cost(p_mode) is null) then
    return json_build_object('ok', false, 'error', 'invite');
  end if;
  if p_reply is not null and not exists (select 1 from public.arena_chat_messages where id = p_reply and not hidden) then p_reply := null; end if;
  insert into public.arena_chat_messages (user_id, body, reply_to, invite_code, invite_mode)
  values (uid, b, p_reply, code, case when code is not null then p_mode end) returning id into nid;
  return json_build_object('ok', true, 'message', public._achat_row(nid));
end $$;

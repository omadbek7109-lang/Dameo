-- DAMEO 0090 (Dec 24, 2026): long messages in the Arena chat for the team only.
-- The project owner (super admin) and the accounts listed in chat_long_users may send up to 2000 characters with line
-- breaks; everyone else keeps 200. Listed accounts may also write @names (not links). Cards, slow mode, repeats, mute
-- and bans are unchanged for all. Same function as in 0082 otherwise. Safe to run twice; no data is touched.
create table if not exists public.chat_long_users (
  user_id    uuid primary key references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.chat_long_users enable row level security;
revoke all on public.chat_long_users from public, anon, authenticated;

create or replace function public._achat_limit(p_uid uuid) returns int
language sql stable security definer set search_path = public as $$
  select case when p_uid is not null and (public.admin_role_of(p_uid) is not distinct from 'super_admin'
                or exists (select 1 from public.chat_long_users where user_id = p_uid)) then 2000 else 200 end
$$;
revoke all on function public._achat_limit(uuid) from public, anon, authenticated;

-- the app asks how long my message may be
create or replace function public.arena_chat_limit() returns int
language sql stable security definer set search_path = public as $$ select public._achat_limit(auth.uid()) $$;
revoke all on function public.arena_chat_limit() from public, anon;
grant execute on function public.arena_chat_limit() to authenticated;

create or replace function public.arena_chat_send(p_body text, p_reply bigint default null, p_code text default null, p_mode text default null) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); b text; last timestamptz; nid bigint; code text := upper(nullif(btrim(coalesce(p_code, '')), ''));
  lim int := public._achat_limit(auth.uid());
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  begin
    if lim > 200 then
      perform public._chat_guard(uid, 'x', 'text'); -- signed in, not banned, not muted
      -- line breaks stay (one empty line at most); spaces are tidied like in every other message
      b := replace(coalesce(p_body, ''), E'\r', '');
      b := regexp_replace(b, '[ \t]+', ' ', 'g');
      b := regexp_replace(b, ' ?\n ?', E'\n', 'g');
      b := btrim(regexp_replace(b, '\n{3,}', E'\n\n', 'g'), E' \n');
      if length(b) < 1 or length(b) > lim then raise exception 'bad length'; end if;
      if b ~ '(\d[\s.-]*){15}\d' then raise exception 'card number not allowed'; end if;
    else
      b := public._chat_guard(uid, p_body, 'text');
    end if;
  exception when others then
    return json_build_object('ok', false, 'error',
      case when sqlerrm like '%card%' then 'card' when sqlerrm like '%muted%' then 'muted' when sqlerrm like '%restricted%' then 'restricted'
           when sqlerrm like '%length%' then 'length' else 'bad' end);
  end;
  -- links: the owner only (0082). @names: also the accounts of chat_long_users, to address a player by name
  if public.admin_role_of(uid) is distinct from 'super_admin'
     and (b ~* '(https?://|www\.|t\.me/|telegram\.me|\m[a-z0-9-]+\.(uz|com|ru|net|org|me|io|app|xyz)\M)' or (lim <= 200 and b ~* '@[a-z0-9_]{4,}')) then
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
notify pgrst, 'reload schema';

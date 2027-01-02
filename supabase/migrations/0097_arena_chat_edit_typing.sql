-- DAMEO 0097 (Jan 2, 2027): Arena chat — a player can change his own message, and everyone sees who is writing now.
--  * arena_chat_edit: own visible message, up to 24 hours old, the same rules as sending (length, cards, links, mute, ban).
--    The first text stays in first_body, so a moderator can see what was written before.
--  * arena_chat_typing: "… yozmoqda". Nothing is stored but the time of the last signal (at most one per 3 s goes out).
--    Moderator accounts never show it: their presence is private (0092).
-- Safe to run twice. Existing messages are not touched.
alter table public.arena_chat_messages add column if not exists edited_at timestamptz;
alter table public.arena_chat_messages add column if not exists first_body text;

create unlogged table if not exists public.arena_chat_typing (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  at      timestamptz not null default now()
);
alter table public.arena_chat_typing enable row level security;
revoke all on public.arena_chat_typing from public, anon, authenticated;

-- the same row as in 0091 plus 'edited'
create or replace function public._achat_row(p_id bigint) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('id', c.id, 'user_id', c.user_id, 'name', p.username, 'avatar', p.avatar, 'rating', p.rating,
    'mod', exists (select 1 from public.chat_long_users u where u.user_id = c.user_id),
    'body', c.body, 'at', (extract(epoch from c.created_at) * 1000)::bigint, 'edited', c.edited_at is not null,
    'invite_code', c.invite_code, 'invite_mode', c.invite_mode,
    'invite_open', (select public._evroom_live(er) from public.event_rooms er where er.code = c.invite_code),
    'reply', (select json_build_object('name', rp.username, 'body', left(r.body, 80))
                from public.arena_chat_messages r join public.profiles rp on rp.id = r.user_id where r.id = c.reply_to and not r.hidden))
  from public.arena_chat_messages c join public.profiles p on p.id = c.user_id
  where c.id = p_id and not c.hidden
$$;
revoke all on function public._achat_row(bigint) from public, anon, authenticated;

create or replace function public.arena_chat_edit(p_id bigint, p_body text) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); b text; m public.arena_chat_messages; lim int := public._achat_limit(auth.uid()); r json;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  -- the text goes through the same checks as in arena_chat_send (0090)
  begin
    if lim > 200 then
      perform public._chat_guard(uid, 'x', 'text');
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
  if public.admin_role_of(uid) is distinct from 'super_admin'
     and (b ~* '(https?://|www\.|t\.me/|telegram\.me|\m[a-z0-9-]+\.(uz|com|ru|net|org|me|io|app|xyz)\M)' or (lim <= 200 and b ~* '@[a-z0-9_]{4,}')) then
    return json_build_object('ok', false, 'error', 'link');
  end if;
  select * into m from public.arena_chat_messages where id = p_id and user_id = uid and not hidden for update;
  if not found or m.invite_code is not null or m.created_at < now() - interval '24 hours' then
    return json_build_object('ok', false, 'error', 'bad');
  end if;
  if m.edited_at > now() - interval '3 seconds' then return json_build_object('ok', false, 'error', 'slow', 'wait_ms', 3000); end if;
  if m.body is distinct from b then
    update public.arena_chat_messages set body = b, edited_at = now(), first_body = coalesce(first_body, m.body) where id = p_id;
    r := public._achat_row(p_id);
    perform public._rt_emit('achat', 'edit', r::jsonb);
  end if;
  return json_build_object('ok', true, 'message', coalesce(r, public._achat_row(p_id)));
end $$;

create or replace function public.arena_chat_typing() returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); p public.profiles;
begin
  if uid is null then return; end if;
  select * into p from public.profiles where id = uid;
  if not found or coalesce(p.muted_until > now(), false) or public._is_banned(uid)
     or exists (select 1 from public.chat_long_users where user_id = uid) then return; end if;
  insert into public.arena_chat_typing as x (user_id, at) values (uid, now())
    on conflict (user_id) do update set at = excluded.at where x.at < now() - interval '3 seconds';
  if not found then return; end if; -- the last signal is younger than 3 s
  perform public._rt_emit('achat', 'typing', jsonb_build_object('id', uid, 'name', p.username));
end $$;

revoke all on function public.arena_chat_edit(bigint, text), public.arena_chat_typing() from public, anon, authenticated;
grant execute on function public.arena_chat_edit(bigint, text), public.arena_chat_typing() to authenticated;
notify pgrst, 'reload schema';

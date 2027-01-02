-- DAMEO 0099 (Jan 2, 2027): Arena chat — pinned messages and the moderators' history. Run after 0098.
--  * who may moderate the chat: the admin roles with 'chat.moderate' (as before) and the accounts shown as "Moderator"
--    in the chat (chat_long_users: @dameo_moderator). Nothing else in the admin panel opens for them.
--  * arena_chat_pinned(): pinned messages, the newest pin first (everybody). admin_arena_chat_pin(id, on): at most 10.
--  * admin_arena_chat_history(): every message, also the removed ones, with who removed it, the text before an edit and
--    the number of reports; by player, by words, only reported / only removed.
--  * a removed message now remembers why: 'author', 'mod' or 'reports' (3 reports still hide a message for everyone).
-- Safe to run twice. Message texts are not touched.
alter table public.arena_chat_messages add column if not exists hidden_why text;
alter table public.arena_chat_messages add column if not exists hidden_by uuid references public.profiles(id) on delete set null;
alter table public.arena_chat_messages add column if not exists hidden_at timestamptz;

-- messages removed before today: what is known about them
update public.arena_chat_messages m set hidden_why = 'mod', hidden_by = a.admin_id, hidden_at = a.created_at
  from (select distinct on (details->>'message') details->>'message' as mid, admin_id, created_at
          from public.admin_audit_logs where action = 'achat.hide' order by details->>'message', created_at) a
 where m.hidden and m.hidden_why is null and a.mid = m.id::text;
update public.arena_chat_messages m
   set hidden_why = case when (select count(*) from public.arena_chat_reports r where r.message_id = m.id) >= 3 then 'reports' else 'author' end
 where m.hidden and m.hidden_why is null;

create table if not exists public.arena_chat_pins (
  message_id bigint primary key references public.arena_chat_messages(id) on delete cascade,
  pinned_by  uuid references public.profiles(id) on delete set null,
  pinned_at  timestamptz not null default now()
);
alter table public.arena_chat_pins enable row level security;
revoke all on public.arena_chat_pins from public, anon, authenticated;
create index if not exists arena_chat_reports_at_idx on public.arena_chat_reports (created_at desc);

create or replace function public._achat_is_mod(p_uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_uid is not null and (public.admin_has_perm(p_uid, 'chat.moderate')
         or exists (select 1 from public.chat_long_users where user_id = p_uid))
$$;
create or replace function public._achat_require_mod() returns uuid
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not public._achat_is_mod(auth.uid()) then raise exception 'forbidden' using errcode = '42501'; end if;
  return auth.uid();
end $$;

/* ------------------------------------------------------------------ removing: the same as before, plus the reason */
create or replace function public.arena_chat_delete(p_id bigint) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  update public.arena_chat_messages set hidden = true, hidden_why = 'author', hidden_by = uid, hidden_at = now()
   where id = p_id and user_id = uid and not hidden;
  if not found then return json_build_object('ok', false); end if;
  delete from public.arena_chat_pins where message_id = p_id;
  perform public._rt_emit('achat', 'hide', jsonb_build_object('id', p_id));
  return json_build_object('ok', true);
end $$;

create or replace function public.arena_chat_report(p_id bigint) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); n int;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if exists (select 1 from public.arena_chat_messages where id = p_id and user_id = uid) then return json_build_object('ok', false, 'error', 'own'); end if;
  insert into public.arena_chat_reports (message_id, user_id) values (p_id, uid) on conflict do nothing;
  select count(*) into n from public.arena_chat_reports where message_id = p_id;
  if n >= 3 then
    update public.arena_chat_messages set hidden = true, hidden_why = 'reports', hidden_at = now() where id = p_id and not hidden;
    if found then
      delete from public.arena_chat_pins where message_id = p_id;
      perform public._rt_emit('achat', 'hide', jsonb_build_object('id', p_id));
    end if;
  end if;
  return json_build_object('ok', true, 'hidden', n >= 3);
end $$;

create or replace function public.admin_arena_chat_hide(p_id bigint, p_reason text) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := public._achat_require_mod(); r text := public._need_reason(p_reason); who uuid;
begin
  select user_id into who from public.arena_chat_messages where id = p_id;
  if not found then raise exception 'message not found'; end if;
  update public.arena_chat_messages set hidden = true, hidden_why = 'mod', hidden_by = uid, hidden_at = now() where id = p_id and not hidden;
  if not found then return json_build_object('ok', true, 'user_id', who); end if; -- already removed: the first reason stays
  delete from public.arena_chat_pins where message_id = p_id;
  perform public._audit(uid, 'achat.hide', 'user', who::text, r, jsonb_build_object('message', p_id));
  perform public._rt_emit('achat', 'hide', jsonb_build_object('id', p_id));
  return json_build_object('ok', true, 'user_id', who);
end $$;

/* ------------------------------------------------------------------ pinned messages */
create or replace function public.arena_chat_pinned() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(public._achat_row(x.id) order by x.pinned_at desc, x.id desc), '[]'::json) from (
    select c.id, k.pinned_at from public.arena_chat_pins k join public.arena_chat_messages c on c.id = k.message_id
     where not c.hidden and not public._is_banned(c.user_id)
     order by k.pinned_at desc, c.id desc limit 10) x
$$;

create or replace function public.admin_arena_chat_pin(p_id bigint, p_on boolean) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := public._achat_require_mod(); who uuid; r json;
begin
  select user_id into who from public.arena_chat_messages where id = p_id and (not p_on or (not hidden and invite_code is null));
  if not found then return json_build_object('ok', false, 'error', 'bad'); end if;
  if p_on then
    insert into public.arena_chat_pins (message_id, pinned_by) values (p_id, uid)
      on conflict (message_id) do update set pinned_by = excluded.pinned_by, pinned_at = now();
    delete from public.arena_chat_pins where message_id in
      (select message_id from public.arena_chat_pins order by (message_id = p_id) desc, pinned_at desc offset 10);
  else
    delete from public.arena_chat_pins where message_id = p_id;
  end if;
  perform public._audit(uid, case when p_on then 'achat.pin' else 'achat.unpin' end, 'user', who::text, null, jsonb_build_object('message', p_id));
  r := public.arena_chat_pinned();
  perform public._rt_emit('achat', 'pins', jsonb_build_object('pins', r::jsonb));
  return json_build_object('ok', true, 'pins', r);
end $$;

/* ------------------------------------------------------------------ for the moderators */
-- am I a moderator here, and how many visible messages were reported since p_since (ms)
create or replace function public.arena_chat_mod(p_since bigint default 0) returns json
language sql stable security definer set search_path = public as $$
  select case when public._achat_is_mod(auth.uid()) then json_build_object('mod', true, 'reported',
      (select count(distinct r.message_id) from public.arena_chat_reports r join public.arena_chat_messages m on m.id = r.message_id
        where not m.hidden and r.created_at > greatest(to_timestamp(coalesce(p_since, 0) / 1000.0), now() - interval '7 days')))
    else json_build_object('mod', false, 'reported', 0) end
$$;

create or replace function public.admin_arena_chat_history(p_before bigint default null, p_user uuid default null, p_kind text default 'all',
  p_query text default null, p_limit int default 40) returns json
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := public._achat_require_mod(); lim int := greatest(1, least(coalesce(p_limit, 40), 100));
  q text := nullif(btrim(coalesce(p_query, '')), '');
begin
  if q is not null then q := '%' || replace(replace(replace(left(q, 60), '\', '\\'), '%', '\%'), '_', '\_') || '%'; end if;
  return coalesce((select json_agg(json_build_object('id', c.id, 'user_id', c.user_id, 'name', p.username, 'avatar', p.avatar, 'rating', p.rating,
      'mod', exists (select 1 from public.chat_long_users u where u.user_id = c.user_id),
      'body', c.body, 'first_body', case when c.first_body is distinct from c.body then c.first_body end, 'edited', c.edited_at is not null,
      'at', (extract(epoch from c.created_at) * 1000)::bigint, 'invite_code', c.invite_code, 'invite_mode', c.invite_mode, 'invite_open', false,
      'hidden', c.hidden, 'why', c.hidden_why, 'hidden_at', (extract(epoch from c.hidden_at) * 1000)::bigint,
      'hidden_by', (select h.username from public.profiles h where h.id = c.hidden_by),
      'reports', (select count(*) from public.arena_chat_reports r where r.message_id = c.id),
      'reply', (select json_build_object('name', rp.username, 'body', left(r.body, 80), 'user_id', rp.id)
                  from public.arena_chat_messages r join public.profiles rp on rp.id = r.user_id where r.id = c.reply_to)) order by c.id desc)
    from (select m.* from public.arena_chat_messages m join public.profiles a on a.id = m.user_id
           where (p_before is null or m.id < p_before) and (p_user is null or m.user_id = p_user)
             and (p_kind is distinct from 'hidden' or m.hidden)
             and (p_kind is distinct from 'reported' or exists (select 1 from public.arena_chat_reports r where r.message_id = m.id))
             and (q is null or m.body ilike q or m.first_body ilike q or a.username ilike q)
           order by m.id desc limit lim) c
    join public.profiles p on p.id = c.user_id), '[]'::json);
end $$;

revoke all on function public._achat_is_mod(uuid), public._achat_require_mod(), public.arena_chat_pinned(), public.admin_arena_chat_pin(bigint, boolean),
  public.arena_chat_mod(bigint), public.admin_arena_chat_history(bigint, uuid, text, text, int),
  public.arena_chat_delete(bigint), public.arena_chat_report(bigint), public.admin_arena_chat_hide(bigint, text) from public, anon, authenticated;
grant execute on function public.arena_chat_pinned(), public.admin_arena_chat_pin(bigint, boolean), public.arena_chat_mod(bigint),
  public.admin_arena_chat_history(bigint, uuid, text, text, int),
  public.arena_chat_delete(bigint), public.arena_chat_report(bigint), public.admin_arena_chat_hide(bigint, text) to authenticated;
notify pgrst, 'reload schema';

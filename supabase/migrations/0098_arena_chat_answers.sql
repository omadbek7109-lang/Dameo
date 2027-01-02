-- DAMEO 0098 (Jan 2, 2027): answers to me in the Arena chat — the "@" on the Arena home card. Run after 0097.
--  * the 'reply' part of a message now also says whose message was answered (user_id), so a changed name does not matter
--  * arena_chat_answers(p_after): ids of the newest visible answers to my messages (3 days, at most 50)
-- Safe to run twice. No data is touched.
create index if not exists arena_chat_reply_idx on public.arena_chat_messages (reply_to) where reply_to is not null;

create or replace function public._achat_row(p_id bigint) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('id', c.id, 'user_id', c.user_id, 'name', p.username, 'avatar', p.avatar, 'rating', p.rating,
    'mod', exists (select 1 from public.chat_long_users u where u.user_id = c.user_id),
    'body', c.body, 'at', (extract(epoch from c.created_at) * 1000)::bigint, 'edited', c.edited_at is not null,
    'invite_code', c.invite_code, 'invite_mode', c.invite_mode,
    'invite_open', (select public._evroom_live(er) from public.event_rooms er where er.code = c.invite_code),
    'reply', (select json_build_object('name', rp.username, 'body', left(r.body, 80), 'user_id', rp.id)
                from public.arena_chat_messages r join public.profiles rp on rp.id = r.user_id where r.id = c.reply_to and not r.hidden))
  from public.arena_chat_messages c join public.profiles p on p.id = c.user_id
  where c.id = p_id and not c.hidden
$$;
revoke all on function public._achat_row(bigint) from public, anon, authenticated;

create or replace function public.arena_chat_answers(p_after bigint default 0) returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(x.id order by x.id), '[]'::json) from (
    select c.id from public.arena_chat_messages mine
      join public.arena_chat_messages c on c.reply_to = mine.id
     where mine.user_id = auth.uid() and not mine.hidden and mine.created_at > now() - interval '6 days'
       and c.id > coalesce(p_after, 0) and c.user_id <> mine.user_id and not c.hidden
       and c.created_at > now() - interval '3 days' and not public._is_banned(c.user_id)
     order by c.id desc limit 50) x
$$;
revoke all on function public.arena_chat_answers(bigint) from public, anon;
grant execute on function public.arena_chat_answers(bigint) to authenticated;
notify pgrst, 'reload schema';

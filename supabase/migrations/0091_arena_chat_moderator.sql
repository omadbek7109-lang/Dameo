-- DAMEO 0091 (Dec 24, 2026): the Arena chat shows "Moderator" instead of the level for the accounts of chat_long_users
-- (0090: @dameo_moderator). Same function as in 0070 plus one field. Safe to run twice; no data is touched.
create or replace function public._achat_row(p_id bigint) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('id', c.id, 'user_id', c.user_id, 'name', p.username, 'avatar', p.avatar, 'rating', p.rating,
    'mod', exists (select 1 from public.chat_long_users u where u.user_id = c.user_id),
    'body', c.body, 'at', (extract(epoch from c.created_at) * 1000)::bigint,
    'invite_code', c.invite_code, 'invite_mode', c.invite_mode,
    'invite_open', (select public._evroom_live(er) from public.event_rooms er where er.code = c.invite_code),
    'reply', (select json_build_object('name', rp.username, 'body', left(r.body, 80))
                from public.arena_chat_messages r join public.profiles rp on rp.id = r.user_id where r.id = c.reply_to and not r.hidden))
  from public.arena_chat_messages c join public.profiles p on p.id = c.user_id
  where c.id = p_id and not c.hidden
$$;
revoke all on function public._achat_row(bigint) from public, anon, authenticated;

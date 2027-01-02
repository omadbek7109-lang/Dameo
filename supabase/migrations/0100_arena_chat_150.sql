-- DAMEO 0100 (Jan 2, 2027): players see the newest 150 messages of the Arena chat, whatever their age (before: 60, not
-- older than 3 days). Older ones leave the chat; nothing is erased — moderators still find them in the history (0099).
-- Safe to run twice.
create or replace function public.arena_chat_recent(p_after bigint default 0, p_limit int default 150) returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(public._achat_row(x.id) order by x.id), '[]'::json) from (
    select c.id from public.arena_chat_messages c
     where not c.hidden and c.id > coalesce(p_after, 0) and not public._is_banned(c.user_id)
     order by c.id desc limit greatest(1, least(coalesce(p_limit, 150), 150))) x
$$;
notify pgrst, 'reload schema';

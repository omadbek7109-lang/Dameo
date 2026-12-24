-- DAMEO 0092 (Dec 24, 2026): the moderator accounts (chat_long_users, 0090) are not shown as online and have no public
-- rating: the presence heartbeat skips them (so they are not counted online and cannot be challenged) and they are not
-- in the rating list. Their games, rating and coins are not changed. Everyone else: as before. Safe to run twice.
create or replace function public.touch_presence() returns void
language sql security definer set search_path = public as $$
  update public.profiles set last_seen = now() where id = auth.uid()
     and not exists (select 1 from public.chat_long_users u where u.user_id = auth.uid());
$$;

-- same as in 0071, without the moderators
create or replace view public.leaderboard as
  select p.id, p.username, p.avatar, p.rating, p.wins, p.losses, p.draws, p.last_seen, p.country, p.last_delta,
         (rank() over (order by p.rating desc, p.wins desc, p.created_at))::int as rank
  from public.profiles p
  where not exists (select 1 from public.prestige pr where pr.user_id = p.id)
    and not exists (select 1 from public.chat_long_users u where u.user_id = p.id);

-- the app hides the online dot, level and rating of these accounts
create or replace function public.chat_moderators() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(user_id), '[]'::json) from public.chat_long_users
$$;
revoke all on function public.chat_moderators() from public;
grant execute on function public.chat_moderators() to anon, authenticated;

-- no longer online from this moment
update public.profiles set last_seen = now() - interval '1 hour'
 where last_seen > now() - interval '1 hour' and exists (select 1 from public.chat_long_users u where u.user_id = profiles.id);
notify pgrst, 'reload schema';

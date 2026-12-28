-- DAMEO 0094 (Dec 29, 2026): Seyf, the weekly rating of the Event games and the title "Hafta qiroli".
-- Additive: new tables and functions, two new columns in event_entries; players' tickets, coins and ratings are not touched.
-- Needed BEFORE the site update. Safe to run twice.
--
--  * Seyf (code-guessing duel) is a new Event mode: 2 tickets. Lupa and 2x yurish cost 100 DAMEO Coins, once per game each.
--  * Points (owner, Dec 29): a win against the bot: easy 1, medium 2, hard 3; a friend online 3; a draw 1; a loss 0. No daily limit.
--    With the same player only the first 5 games of a day count. Week: Monday to Sunday, Tashkent time.
--  * One paid game (event_entries) gives one result. The bot's level is written down when the ticket is taken. A page that is
--    reloaded in the middle starts the same paid game again; that second try gives no points.
--  * Online both players report the result. If they contradict each other, the game gives nobody points (void).
--  * The games themselves run on the phones, so the numbers are what the apps report: the prize is sent by the admin by hand,
--    after looking at the audit the bot writes to him (games, levels, fastest win, opponents).
--  * After the week the first place is frozen (event_week_winners) and carries the title for the next week.

create or replace function public._ticket_cost(p_mode text) returns int
language sql immutable set search_path = public as $$
  select case p_mode when 'kings' then 1 when 'reverse' then 1 when 'quiz' then 2 when 'bomb' then 2 when 'fog' then 2
                     when 'trivia' then 5 when 'choice' then 2 when 'wheel' then 2 when 'mine' then 2 when 'seyf' then 2 end
$$;

/* ---------------------------------------------------------------- the paid game knows the bot's level */
alter table public.event_entries add column if not exists lvl text check (lvl in ('easy', 'medium', 'hard'));
alter table public.event_entries add column if not exists again boolean not null default false;   -- the page was reloaded

create or replace function public.event_enter(p_mode text, p_pass text, p_lvl text) returns json
language plpgsql security definer set search_path = public as $$
declare r json := public.event_enter(p_mode, p_pass); uid uuid := auth.uid();
begin
  if (r->>'ok')::boolean then
    if (r->>'charged')::boolean then
      update public.event_entries set lvl = p_lvl where user_id = uid and pass = p_pass and p_lvl in ('easy', 'medium', 'hard');
    else   -- (a call repeated at once by a bad connection is not a reload)
      update public.event_entries set again = true
       where user_id = uid and pass = p_pass and not online and created_at < now() - interval '8 seconds';
    end if;
  end if;
  return r;
end $$;

-- Seyf: Lupa / 2x yurish. Once per game and kind: asking again for the same game costs nothing more.
create or replace function public.event_power(p_pass text, p_kind text) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); b bigint;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_kind is null or p_kind not in ('lupa', 'x2') then return json_build_object('ok', false, 'error', 'kind'); end if;
  if not exists (select 1 from public.event_entries where user_id = uid and pass = p_pass and mode = 'seyf' and created_at > now() - interval '3 hours') then
    return json_build_object('ok', false, 'error', 'entry');
  end if;
  begin
    b := public._wallet_apply(uid, -100, 'purchase', 'event', 'seyf:' || p_kind, 'evp:' || p_kind || ':' || p_pass, case p_kind when 'lupa' then 'Seyf: Lupa' else 'Seyf: 2x' end, null);
  exception when others then
    if sqlerrm = 'insufficient funds' then return json_build_object('ok', false, 'error', 'coins'); end if;
    raise;
  end;
  return json_build_object('ok', true, 'balance', b);
end $$;

/* ================================================================= results and points */
create table if not exists public.event_results (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  game       text not null,                                   -- 'b:<pass>' vs the bot, 'room:<CODE>' online
  week       date not null,                                   -- Monday, Tashkent
  day        date not null,
  mode       text not null,
  against    text not null check (against in ('easy', 'medium', 'hard', 'friend')),
  opp_id     uuid references public.profiles(id) on delete set null,
  result     text not null check (result in ('win', 'draw', 'loss')),
  points     int  not null default 0 check (points between 0 and 3),
  secs       int  not null default 0,                         -- from the ticket to the result
  void       boolean not null default false,
  note       text,                                            -- why a win gave nothing: again, fast, late, unpaid, limit, contradiction
  created_at timestamptz not null default now(),
  primary key (user_id, game)
);
create index if not exists event_results_week_idx on public.event_results (week, user_id);
create index if not exists event_results_opp_idx on public.event_results (user_id, opp_id, day) where opp_id is not null;
alter table public.event_results enable row level security;
revoke all on public.event_results from anon, authenticated;

create or replace function public._event_day(p_at timestamptz) returns date
language sql immutable set search_path = public as $$ select (p_at at time zone 'Asia/Tashkent')::date $$;
create or replace function public._event_week(p_at timestamptz) returns date
language sql immutable set search_path = public as $$ select date_trunc('week', p_at at time zone 'Asia/Tashkent')::date $$;

-- a finished Event game → the points it gave. Repeating the call gives the same answer and adds nothing.
create or replace function public.event_result(p_pass text, p_result text) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); e public.event_entries; rm public.event_rooms; o public.event_results; me public.event_results;
        code text; g text; ag text; opp uuid; pts int := 0; why text; bad boolean := false; full_ boolean := false;
        d date := public._event_day(now()); w date := public._event_week(now()); s int;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_result is null or p_result not in ('win', 'draw', 'loss') then return json_build_object('ok', false, 'error', 'result'); end if;
  if public._is_banned(uid) then return json_build_object('ok', false, 'error', 'restricted'); end if;
  select * into e from public.event_entries where user_id = uid and pass = p_pass;
  if not found then return json_build_object('ok', false, 'error', 'entry'); end if;
  if e.online then
    code := split_part(p_pass, ':', 2);
    g := 'room:' || code;
  else g := p_pass; end if;
  perform pg_advisory_xact_lock(hashtextextended('evres:' || g, 0));
  select * into me from public.event_results where user_id = uid and game = g;
  if not found then
    s := least(greatest(extract(epoch from now() - e.created_at), 0), 86400)::int;
    if e.online then
      ag := 'friend';
      select * into rm from public.event_rooms where event_rooms.code = split_part(p_pass, ':', 2);
      if not found or uid not in (rm.host_id, coalesce(rm.guest_id, rm.host_id)) or rm.guest_id is null or rm.host_id = rm.guest_id then
        return json_build_object('ok', false, 'error', 'room');
      end if;
      opp := case when rm.host_id = uid then rm.guest_id else rm.host_id end;
      pts := case p_result when 'win' then 3 when 'draw' then 1 else 0 end;
      select count(*) >= 5 into full_ from public.event_results x where x.user_id = uid and x.opp_id = opp and x.day = d;
      if full_ then why := 'limit';
      elsif not exists (select 1 from public.event_entries x where x.user_id = opp and x.online and split_part(x.pass, ':', 2) = split_part(p_pass, ':', 2)) then
        why := 'unpaid';
      elsif s > 3 * 3600 then why := 'late'; end if;
      select * into o from public.event_results x where x.user_id = opp and x.game = g;
      if found and (p_result, o.result) not in (('win', 'loss'), ('loss', 'win'), ('draw', 'draw')) then
        bad := true; why := 'contradiction';
        update public.event_results set points = 0, void = true, note = 'contradiction' where user_id = opp and game = g;
      end if;
    else
      ag := coalesce(e.lvl, 'easy');
      pts := case p_result when 'win' then case ag when 'hard' then 3 when 'medium' then 2 else 1 end when 'draw' then 1 else 0 end;
      if e.lvl is null then why := 'level';                    -- an app opened before the update
      elsif e.again then why := 'again';
      elsif p_result <> 'loss' and s < 10 then why := 'fast';
      elsif s > 6 * 3600 then why := 'late'; end if;
    end if;
    if why is not null then pts := 0; end if;
    insert into public.event_results (user_id, game, week, day, mode, against, opp_id, result, points, secs, void, note)
      values (uid, g, w, d, e.mode, ag, opp, p_result, pts, s, bad, why) returning * into me;
  end if;
  return json_build_object('ok', true, 'points', me.points, 'why', me.note,
    'total', (select coalesce(sum(points), 0) from public.event_results where user_id = uid and week = w));
end $$;

/* ================================================================= the table, the winner and the title */
-- same points: the player who reached them first is higher
create or replace function public._event_board(p_week date)
returns table (user_id uuid, points int, wins int, games int, reached_at timestamptz, rank int)
language sql stable security definer set search_path = public as $$
  select x.user_id, x.points, x.wins, x.games, x.reached_at,
         (row_number() over (order by x.points desc, x.reached_at, x.user_id))::int
    from (select r.user_id, sum(r.points)::int as points, (count(*) filter (where r.result = 'win' and r.points > 0))::int as wins,
                 count(*)::int as games, max(r.created_at) filter (where r.points > 0) as reached_at
            from public.event_results r where r.week = p_week group by r.user_id having sum(r.points) > 0) x
   where not public._is_banned(x.user_id) and not exists (select 1 from public.chat_long_users m where m.user_id = x.user_id)
$$;

create table if not exists public.event_week_winners (
  week               date primary key,
  user_id            uuid not null references public.profiles(id) on delete cascade,
  points             int not null,
  wins               int not null,
  games              int not null,
  players            int not null,
  stats              jsonb not null default '{}'::jsonb,
  runner_up          jsonb,
  tg_id              bigint,
  username           text,
  created_at         timestamptz not null default now(),
  winner_notified_at timestamptz,
  winner_error       text,
  admin_notified_at  timestamptz,
  notify_claimed_at  timestamptz,
  notify_attempts    int not null default 0
);
alter table public.event_week_winners enable row level security;
revoke all on public.event_week_winners from anon, authenticated;
grant select, update on public.event_week_winners to service_role;

create or replace function public._event_week_freeze() returns int
language plpgsql security definer set search_path = public as $$
declare w date; b record; n int := 0;
begin
  -- a week is final 2 minutes after Sunday midnight in Tashkent
  for w in select distinct r.week from public.event_results r
            where r.week < public._event_week(now() - interval '2 minutes')
              and not exists (select 1 from public.event_week_winners x where x.week = r.week) order by 1
  loop
    select * into b from public._event_board(w) where rank = 1;
    continue when not found;
    insert into public.event_week_winners (week, user_id, points, wins, games, players, stats, runner_up, tg_id, username)
    select w, b.user_id, b.points, b.wins, b.games, (select count(*) from public._event_board(w)),
           (select jsonb_build_object('easy', count(*) filter (where against = 'easy' and result = 'win'), 'medium', count(*) filter (where against = 'medium' and result = 'win'),
                     'hard', count(*) filter (where against = 'hard' and result = 'win'), 'friend', count(*) filter (where against = 'friend' and result = 'win'),
                     'friends', count(distinct opp_id), 'void', count(*) filter (where void), 'losses', count(*) filter (where result = 'loss'),
                     'fastest', min(secs) filter (where result = 'win' and points > 0),
                     'median', percentile_cont(0.5) within group (order by secs) filter (where result = 'win' and points > 0))
              from public.event_results r where r.week = w and r.user_id = b.user_id),
           (select jsonb_build_object('username', p.username, 'points', z.points) from public._event_board(w) z join public.profiles p on p.id = z.user_id where z.rank = 2),
           p.tg_id, p.username
      from public.profiles p where p.id = b.user_id
    on conflict (week) do nothing;
    if found then n := n + 1; end if;
  end loop;
  return n;
end $$;

-- who wears "Hafta qiroli" this week, and how many times each player has won it
create or replace function public.event_title() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'king', (select user_id from public.event_week_winners where week = public._event_week(now()) - 7 and not public._is_banned(user_id)),
    'ends_at', (extract(epoch from (public._event_week(now()) + 7)::timestamp at time zone 'Asia/Tashkent') * 1000)::bigint,
    'times', coalesce((select json_object_agg(user_id, n) from (select user_id, count(*) n from public.event_week_winners group by 1) t), '{}'::json))
$$;

-- the "Haftalik reyting" tab: my points, the best 20, my place
create or replace function public.event_week() returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); w date := public._event_week(now());
begin
  if exists (select 1 from public.event_results r where r.week < public._event_week(now() - interval '2 minutes')
               and not exists (select 1 from public.event_week_winners x where x.week = r.week)) then
    perform public._event_week_freeze();
  end if;
  return json_build_object(
    'ends_at', (extract(epoch from (w + 7)::timestamp at time zone 'Asia/Tashkent') * 1000)::bigint,
    'now', (extract(epoch from now()) * 1000)::bigint,
    'players', (select count(*) from public._event_board(w)),
    'me', (select json_build_object('points', coalesce(sum(r.points), 0), 'today', coalesce(sum(r.points) filter (where r.day = public._event_day(now())), 0),
             'wins', count(*) filter (where r.result = 'win' and r.points > 0), 'rank', (select b.rank from public._event_board(w) b where b.user_id = uid))
             from public.event_results r where r.user_id = uid and r.week = w),
    'top', coalesce((select json_agg(json_build_object('id', b.user_id, 'name', p.username, 'avatar', p.avatar, 'points', b.points, 'wins', b.wins, 'rank', b.rank) order by b.rank)
             from public._event_board(w) b join public.profiles p on p.id = b.user_id where b.rank <= 20), '[]'::json),
    'last', (select json_build_object('id', x.user_id, 'name', p.username, 'avatar', p.avatar, 'points', x.points)
             from public.event_week_winners x join public.profiles p on p.id = x.user_id where x.week = w - 7));
end $$;

/* ---------------------------------------------------------------- the bot tells the winner and the admin (Edge Function daily-winner) */
create or replace function public.event_week_tick() returns json
language plpgsql security definer set search_path = public as $$
declare f int := public._event_week_freeze(); pending int;
begin
  select count(*) into pending from public.event_week_winners
   where (admin_notified_at is null or (tg_id is not null and winner_notified_at is null and winner_error is null))
     and notify_attempts < 300 and (notify_claimed_at is null or notify_claimed_at < now() - interval '3 minutes');
  if pending > 0 and exists (select 1 from pg_extension where extname = 'pg_net') then
    perform net.http_post(url := 'http://kong:8000/functions/v1/daily-winner', body := '{}'::jsonb, headers := '{"Content-Type":"application/json"}'::jsonb);
  end if;
  return json_build_object('frozen', f, 'pending', pending);
end $$;

create or replace function public.event_week_claim() returns setof public.event_week_winners
language sql security definer set search_path = public as $$
  update public.event_week_winners w set notify_claimed_at = now(), notify_attempts = notify_attempts + 1
   where (admin_notified_at is null or (tg_id is not null and winner_notified_at is null and winner_error is null))
     and notify_attempts < 300 and (notify_claimed_at is null or notify_claimed_at < now() - interval '2 minutes')
  returning w.*
$$;
create or replace function public.event_week_done(p_week date, p_winner_ok boolean, p_winner_error text, p_admin_ok boolean) returns void
language sql security definer set search_path = public as $$
  update public.event_week_winners set
    winner_notified_at = case when p_winner_ok then coalesce(winner_notified_at, now()) else winner_notified_at end,
    winner_error = case when p_winner_ok then null else coalesce(nullif(p_winner_error, ''), winner_error) end,
    admin_notified_at = case when p_admin_ok then coalesce(admin_notified_at, now()) else admin_notified_at end
   where week = p_week
$$;

revoke all on function public.event_enter(text, text, text), public.event_power(text, text), public.event_result(text, text), public._event_day(timestamptz),
  public._event_week(timestamptz), public._event_board(date), public._event_week_freeze(), public.event_title(), public.event_week(),
  public.event_week_tick(), public.event_week_claim(), public.event_week_done(date, boolean, text, boolean) from public, anon, authenticated;
grant execute on function public.event_enter(text, text, text), public.event_power(text, text), public.event_result(text, text) to authenticated;
grant execute on function public.event_title(), public.event_week() to anon, authenticated;
grant execute on function public.event_week_tick(), public.event_week_claim(), public.event_week_done(date, boolean, text, boolean) to service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('dameo-event-week', '*/5 * * * *', 'select public.event_week_tick()');
  end if;
end $$;

notify pgrst, 'reload schema';

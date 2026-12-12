-- DAMEO 0071 (Dec 12, 2026): Afsona + Prestige, and the winter Turnirlar (🧸 most invites in a day + winners).
-- Rules agreed with the owner (Dec 8–10, 2026), built and tested in the beta first (src/services/prestige.ts is the spec):
--  * Level 100 = rating 11 100. A player who reaches it becomes an "Afsona" (numbered #001, #002, … in order). His rating
--    is locked at 11 100 for ever (rated games no longer move it) and he leaves the normal rating list: from then on he
--    climbs the Prestige ladder (6 levels, shown in the "Afsonalar" tab).
--  * Prestige points (PO): counted live games vs real players only — win +2 (+4 over a top-30 player), loss −1 (−2 from
--    Prestige IV), draw 0; not counted: bots/virtual players, games under 12 moves, more than 5 games a day with one opponent.
--  * Each level needs its own PO (500 / 1 000 / 2 000 / 3 500 / 5 500 / 8 000) and a condition: I none, II a 10-win
--    streak, III beat 3 different top-10 players, IV play 20 of the last 30 days, V a 20-win streak, VI a season Top 3.
--    A reached level is never lost.
--  * Rating above 11 100 at the moment of becoming an Afsona is turned into PO at 10 rating = 1 PO (owner, 12 Dec 2026:
--    mercury 12 317 → 1 217 over → 121 PO toward Prestige I), and Afsona #001 (mercury) gets his hand-drawn frame as a gift.

/* ================================================================= Prestige */
create sequence if not exists public.legend_no_seq start 1;

create table if not exists public.prestige (
  user_id      uuid primary key references public.profiles(id) on delete cascade,
  legend_no    int  not null unique,
  legend_at    timestamptz not null default now(),
  level        smallint not null default 0 check (level between 0 and 6),
  points       int  not null default 0 check (points >= 0),
  cur_streak   int  not null default 0,
  best_streak  int  not null default 0,
  top10_beaten uuid[] not null default '{}',
  active_days  date[] not null default '{}',
  season_top3  boolean not null default false,
  from_rating  int,                                   -- the rating it was made from (audit)
  conv10       boolean not null default true,           -- the rating above 11 100 was turned into PO at 10 : 1
  updated_at   timestamptz not null default now()
);
alter table public.prestige add column if not exists conv10 boolean not null default false;
alter table public.prestige enable row level security;
revoke all on public.prestige from anon, authenticated;

create or replace function public.prestige_need(p_level int) returns int
language sql immutable set search_path = public as $$
  select (array[500, 1000, 2000, 3500, 5500, 8000])[p_level];
$$;

create or replace function public.prestige_gate_ok(s public.prestige, p_level int, p_now timestamptz) returns boolean
language sql stable set search_path = public as $$
  select case p_level
    when 1 then true
    when 2 then s.best_streak >= 10
    when 3 then coalesce(array_length(s.top10_beaten, 1), 0) >= 3
    when 4 then (select count(distinct d) from unnest(s.active_days) d
                 where d >= ((p_now at time zone 'Asia/Tashkent')::date - 29)) >= 20
    when 5 then s.best_streak >= 20
    when 6 then s.season_top3
    else false end;
$$;

-- promote while both the PO and the condition of the next level are met; a level is never taken away
create or replace function public._prestige_settle(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare s public.prestige;
begin
  select * into s from public.prestige where user_id = p_user for update;
  if not found then return; end if;
  while s.level < 6 and s.points >= public.prestige_need(s.level + 1) and public.prestige_gate_ok(s, s.level + 1, now()) loop
    s.points := s.points - public.prestige_need(s.level + 1);
    s.level := s.level + 1;
  end loop;
  if s.level = 6 then s.points := 0; end if;
  update public.prestige set level = s.level, points = s.points, updated_at = now() where user_id = p_user;
end $$;

-- the rating lock: an Afsona stays at 11 100; reaching 11 100 makes an Afsona (the rest above turns into PO)
create or replace function public._prestige_rating_lock() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.rating is not distinct from old.rating then return new; end if;
  if exists (select 1 from public.prestige where user_id = new.id) then
    new.rating := 11100;
  elsif new.rating >= 11100 then
    insert into public.prestige (user_id, legend_no, points, from_rating)
    values (new.id, nextval('public.legend_no_seq'), (new.rating - 11100) / 10, new.rating)
    on conflict (user_id) do nothing;
    perform public._prestige_settle(new.id);
    new.rating := 11100;
  end if;
  return new;
end $$;
drop trigger if exists prestige_rating_lock on public.profiles;
create trigger prestige_rating_lock before update of rating on public.profiles
  for each row execute function public._prestige_rating_lock();

-- an Afsona's game shows no rating change (his rating is locked)
create or replace function public._prestige_match_delta() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.rating_applied and not coalesce(old.rating_applied, false) then
    if new.white_delta is not null and exists (select 1 from public.prestige where user_id = new.white_id) then new.white_delta := 0; end if;
    if new.black_delta is not null and exists (select 1 from public.prestige where user_id = new.black_id) then new.black_delta := 0; end if;
  end if;
  return new;
end $$;
drop trigger if exists prestige_match_delta on public.matches;
create trigger prestige_match_delta before update of rating_applied on public.matches
  for each row execute function public._prestige_match_delta();

-- one finished game for one player (uncounted games change nothing)
create or replace function public.prestige_apply_game(
  p_user uuid, p_result text, p_vs_human boolean, p_moves int,
  p_opponent uuid, p_opponent_rank int, p_pair_games_today int, p_at timestamptz default now()
) returns int language plpgsql security definer set search_path = public as $$
declare s public.prestige; delta int := 0; day date := (p_at at time zone 'Asia/Tashkent')::date;
begin
  select * into s from public.prestige where user_id = p_user for update;
  if not found then return 0; end if;
  if not p_vs_human or p_moves < 12 or p_pair_games_today > 5 then return 0; end if;
  if s.level < 6 then
    delta := case p_result
      when 'win'  then case when p_opponent_rank is not null and p_opponent_rank <= 30 then 4 else 2 end
      when 'loss' then case when s.level >= 4 then -2 else -1 end
      else 0 end;
  end if;
  s.points := greatest(0, s.points + delta);
  s.cur_streak := case when p_result = 'win' then s.cur_streak + 1 else 0 end;
  s.best_streak := greatest(s.best_streak, s.cur_streak);
  if not (day = any(s.active_days)) then
    s.active_days := (array_append(s.active_days, day))[greatest(1, coalesce(array_length(s.active_days, 1), 0) - 58):];
  end if;
  if p_result = 'win' and p_opponent_rank is not null and p_opponent_rank <= 10 and not (p_opponent = any(s.top10_beaten)) then
    s.top10_beaten := array_append(s.top10_beaten, p_opponent);
  end if;
  update public.prestige set points = s.points, cur_streak = s.cur_streak, best_streak = s.best_streak,
    active_days = s.active_days, top10_beaten = s.top10_beaten, updated_at = now() where user_id = p_user;
  perform public._prestige_settle(p_user);
  return delta;
end $$;

-- after a rated game is settled: PO for each Afsona in it
create or replace function public._prestige_after_match() returns trigger
language plpgsql security definer set search_path = public as $$
declare pair int; wr int; br int;
begin
  if not (new.rating_applied and not coalesce(old.rating_applied, false)) then return null; end if;
  if new.white_id is null or new.black_id is null then return null; end if;
  if not exists (select 1 from public.prestige where user_id in (new.white_id, new.black_id)) then return null; end if;
  select count(*) into pair from public.matches x
   where x.rating_applied and x.status = 'finished'
     and ((x.white_id = new.white_id and x.black_id = new.black_id) or (x.white_id = new.black_id and x.black_id = new.white_id))
     and (coalesce(x.ended_at, x.created_at) at time zone 'Asia/Tashkent')::date = (coalesce(new.ended_at, now()) at time zone 'Asia/Tashkent')::date
     and coalesce(x.result, '') <> 'draw';
  select rank into wr from public.leaderboard where id = new.white_id;
  select rank into br from public.leaderboard where id = new.black_id;
  perform public.prestige_apply_game(new.white_id,
    case new.result when 'white' then 'win' when 'black' then 'loss' else 'draw' end,
    new.virtual_id is null and not coalesce(new.vs_bot, false), coalesce(new.move_count, 0), new.black_id, br, pair, coalesce(new.ended_at, now()));
  perform public.prestige_apply_game(new.black_id,
    case new.result when 'black' then 'win' when 'white' then 'loss' else 'draw' end,
    new.virtual_id is null and not coalesce(new.vs_bot, false), coalesce(new.move_count, 0), new.white_id, wr, pair, coalesce(new.ended_at, now()));
  return null;
exception when others then
  return null;   -- Prestige must never break a game result
end $$;
drop trigger if exists prestige_after_match on public.matches;
create trigger prestige_after_match after update of rating_applied on public.matches
  for each row execute function public._prestige_after_match();

-- Afsonas leave the normal rating list (they are in "Afsonalar")
create or replace view public.leaderboard as
  select p.id, p.username, p.avatar, p.rating, p.wins, p.losses, p.draws, p.last_seen, p.country, p.last_delta,
         (rank() over (order by p.rating desc, p.wins desc, p.created_at))::int as rank
  from public.profiles p
  where not exists (select 1 from public.prestige pr where pr.user_id = p.id);

-- the Afsonalar board (+ the players closest to Level 100), public like the leaderboard
create or replace function public.prestige_board() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'legends', coalesce((select json_agg(json_build_object(
        'user_id', s.user_id, 'username', p.username, 'avatar', p.avatar, 'rating', p.rating,
        'legend_no', s.legend_no, 'legend_at', (extract(epoch from s.legend_at) * 1000)::bigint,
        'level', s.level, 'points', s.points, 'cur_streak', s.cur_streak, 'best_streak', s.best_streak,
        'top10', coalesce(array_length(s.top10_beaten, 1), 0),
        'active30', (select count(distinct d) from unnest(s.active_days) d where d >= ((now() at time zone 'Asia/Tashkent')::date - 29)),
        'season_top3', s.season_top3)
      order by s.level desc, s.points desc, s.legend_no) from public.prestige s join public.profiles p on p.id = s.user_id), '[]'::json),
    'closest', coalesce((select json_agg(json_build_object('user_id', l.id, 'username', l.username, 'avatar', l.avatar, 'rating', l.rating) order by l.rank)
      from (select * from public.leaderboard order by rank limit 5) l), '[]'::json))
$$;

/* ================================================================= Afsona #001: his hand-drawn frame */
do $$
declare r record;
begin
  -- everyone already at Level 100 becomes an Afsona now, highest rating first (#001 = mercury)
  for r in select id, rating from public.profiles where rating >= 11100
             and not exists (select 1 from public.prestige x where x.user_id = profiles.id)
           order by rating desc, created_at loop
    insert into public.prestige (user_id, legend_no, points, from_rating, conv10)
    values (r.id, nextval('public.legend_no_seq'), (r.rating - 11100) / 10, r.rating, true);
    perform public._prestige_settle(r.id);
    update public.profiles set rating = 11100 where id = r.id;
  end loop;
  -- an earlier run of this file gave the rating above 11 100 as PO 1:1 — redo it at 10 : 1, keeping the PO earned in games since
  for r in select * from public.prestige where not conv10 and from_rating is not null loop
    update public.prestige set
      level = 0,
      points = greatest(0, (r.from_rating - 11100) / 10
               + (coalesce((select sum(public.prestige_need(k)) from generate_series(1, r.level) k), 0) + r.points - (r.from_rating - 11100))),
      conv10 = true, updated_at = now()
    where user_id = r.user_id;
    perform public._prestige_settle(r.user_id);
  end loop;
  update public.prestige set conv10 = true where not conv10;
  -- the personal frame (gift, for ever) for Afsona #001, and it goes on right away
  for r in select user_id from public.prestige where legend_no = 1 loop
    insert into public.pass_cosmetics (user_id, kind, id, season, until) values (r.user_id, 'frame', 'f-afsona-001', 2, null)
    on conflict do nothing;
    insert into public.pass_equipped (user_id, kind, id) values (r.user_id, 'frame', 'f-afsona-001')
    on conflict (user_id, kind) do update set id = excluded.id;
  end loop;
end $$;

/* ================================================================= Turnirlar: 🧸 most friends invited today */
-- A friend counts once he finishes 1 game; friends who joined today but have not played yet are shown as "pending".
create or replace function public.invite_board(p_day date default null) returns json
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid(); d date := coalesce(p_day, (now() at time zone 'Asia/Tashkent')::date);
begin
  return (
    with t as (
      select r.inviter_id, count(*) filter (where r.games >= 1)::int as friends, count(*) filter (where r.games = 0)::int as pending,
             min(r.created_at) as first_at
        from public.referrals r
       where (r.created_at at time zone 'Asia/Tashkent')::date = d
       group by r.inviter_id
    ), ranked as (
      select t.*, rank() over (order by t.friends desc, t.first_at)::int as rk from t where t.friends > 0
    )
    select json_build_object(
      'day', d,
      'top', coalesce((select json_agg(json_build_object('user_id', x.inviter_id, 'username', p.username, 'avatar', p.avatar,
               'friends', x.friends, 'pending', x.pending, 'rank', x.rk) order by x.rk) from (select * from ranked order by rk limit 10) x
               join public.profiles p on p.id = x.inviter_id), '[]'::json),
      'me', (select json_build_object('friends', coalesce(r2.friends, t2.friends, 0), 'pending', coalesce(t2.pending, 0), 'rank', r2.rk)
               from (select 1) one left join t t2 on t2.inviter_id = uid left join ranked r2 on r2.inviter_id = uid where uid is not null),
      'award', (select json_build_object('user_id', a.user_id, 'username', a.username, 'points', a.points)
                  from public.tour_awards a where a.kind = 'invite' and a.day = d - 1),
      'yesterday', (select json_build_object('user_id', y.inviter_id, 'username', p.username, 'friends', y.friends)
                      from (select r.inviter_id, count(*) filter (where r.games >= 1) as friends, min(r.created_at) as fa
                              from public.referrals r where (r.created_at at time zone 'Asia/Tashkent')::date = d - 1
                             group by r.inviter_id having count(*) filter (where r.games >= 1) > 0
                             order by 2 desc, 3 limit 1) y join public.profiles p on p.id = y.inviter_id))
  );
end $$;

-- the 🧸 is given by hand by the admin (it is a real Telegram gift); this keeps who got it, for the "G'oliblar" list
create table if not exists public.tour_awards (
  kind      text not null check (kind in ('invite', 'daily')),
  day       date not null,
  user_id   uuid not null references public.profiles(id) on delete cascade,
  username  text,
  points    int not null default 0,
  given_by  uuid references public.profiles(id) on delete set null,
  given_at  timestamptz not null default now(),
  primary key (kind, day)
);
alter table public.tour_awards enable row level security;
revoke all on public.tour_awards from anon, authenticated;

create or replace function public.admin_tour_award(p_kind text, p_day date, p_user uuid, p_points int, p_reason text) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := public._admin_require('balance.adjust'); r text := public._need_reason(p_reason); nm text;
begin
  if p_kind not in ('invite', 'daily') then raise exception 'bad kind'; end if;
  select username into nm from public.profiles where id = p_user;
  if nm is null then raise exception 'user not found'; end if;
  insert into public.tour_awards (kind, day, user_id, username, points, given_by) values (p_kind, p_day, p_user, nm, coalesce(p_points, 0), uid)
  on conflict (kind, day) do update set user_id = excluded.user_id, username = excluded.username, points = excluded.points,
    given_by = excluded.given_by, given_at = now();
  perform public._audit(uid, 'tour.award', 'user', p_user::text, r, jsonb_build_object('kind', p_kind, 'day', p_day));
  return json_build_object('ok', true);
end $$;

-- the last 7 days: who got the 🧸 (invites: given by the admin; Dameo Daily: the day's winner)
create or replace function public.tour_winners() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object('day', g.d,
      'invite', (select json_build_object('user_id', a.user_id, 'username', a.username, 'points', a.points, 'avatar', p.avatar)
                   from public.tour_awards a left join public.profiles p on p.id = a.user_id where a.kind = 'invite' and a.day = g.d),
      'daily', (select json_build_object('user_id', w.user_id, 'username', coalesce(p.username, w.username), 'points', w.points, 'avatar', p.avatar)
                  from public.daily_winners w left join public.profiles p on p.id = w.user_id where w.day = g.d))
    order by g.d desc), '[]'::json)
  from (select ((now() at time zone 'Asia/Tashkent')::date - k) as d from generate_series(1, 7) k) g
$$;

revoke all on function public.prestige_need(int), public.prestige_gate_ok(public.prestige, int, timestamptz), public._prestige_settle(uuid),
  public._prestige_rating_lock(), public._prestige_match_delta(), public.prestige_apply_game(uuid, text, boolean, int, uuid, int, int, timestamptz),
  public._prestige_after_match(), public.prestige_board(), public.invite_board(date), public.admin_tour_award(text, date, uuid, int, text),
  public.tour_winners() from public, anon, authenticated;
grant execute on function public.prestige_board(), public.invite_board(date), public.tour_winners() to anon, authenticated;
grant execute on function public.admin_tour_award(text, date, uuid, int, text) to authenticated;
grant select on public.leaderboard to anon, authenticated;

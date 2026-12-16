-- DAMEO 0077 (Dec 16, 2026): virtual players — ratings move with their games again, and a new name after every 5 games.
--  1) Rating: after a rated game the virtual player gains/loses the same 10–25 the player lost/won (matches.black_delta).
--     Replaces the fixed ratings of 0066. So they can't drift away from their strength again (Pro had fallen to 165),
--     each level stays inside its own band: beginner 900–1500, normal 1400–2400, pro 2300–3000. At the edge of the band
--     the rating waits there until a result takes it back. The player's own +/- is not affected by the band.
--  2) Name: after 5 finished games the virtual player gets a new random name (by gender; never one in use by another
--     virtual player or a real player, nor one of its own last names). It happens only between games — never during a
--     running game, and at least 1 minute after the last one — checked every minute.
--  3) Past games keep the name the virtual player had at that time (virtual_name_log).
-- It stays the same opponent (id, avatar, level, style, record) and is still marked as virtual on its card and in Help.
-- Additive: apply_match_result / virtual_match are not touched; players' ratings, coins and games are not changed. Re-runnable.

alter table public.virtual_players add column if not exists games_since_rename int not null default 0;

/* ================================================================= 1) rating */
create or replace function public._virtual_band(p_level text, out lo int, out hi int)
language sql immutable set search_path = public as $$
  select case p_level when 'beginner' then 900 when 'pro' then 2300 else 1400 end,
         case p_level when 'beginner' then 1500 when 'pro' then 3000 else 2400 end
$$;
revoke all on function public._virtual_band(text) from public, anon, authenticated;

create or replace function public._virtual_rating_move() returns trigger
language plpgsql security definer set search_path = public as $$
declare d int := coalesce(new.black_delta, 0);
begin
  update public.virtual_players v
     set rating = case when d > 0 then greatest(v.rating, least(b.hi, v.rating + d))
                       else least(v.rating, greatest(b.lo, v.rating + d)) end
    from public.virtual_players s, lateral public._virtual_band(s.level) b
   where v.id = new.virtual_id and s.id = v.id;
  return null;
end $$;
revoke all on function public._virtual_rating_move() from public, anon, authenticated;

drop trigger if exists virtual_rating_move on public.matches;
create trigger virtual_rating_move after update of rating_applied on public.matches
  for each row when (new.virtual_id is not null and new.rating_applied and not old.rating_applied and coalesce(new.black_delta, 0) <> 0)
  execute function public._virtual_rating_move();

/* ================================================================= 2) a new name after every 5 games */
create or replace function public._virtual_count_game() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.virtual_players set games_since_rename = games_since_rename + 1 where id = new.virtual_id;
  return null;
end $$;
revoke all on function public._virtual_count_game() from public, anon, authenticated;

drop trigger if exists virtual_count_game on public.matches;
create trigger virtual_count_game after update of status on public.matches
  for each row when (new.virtual_id is not null and old.status = 'active' and new.status = 'finished')
  execute function public._virtual_count_game();

-- old names, written on every rename (automatic or by the admin)
create table if not exists public.virtual_name_log (
  id         bigint generated always as identity primary key,
  virtual_id uuid not null references public.virtual_players(id) on delete cascade,
  nickname   text not null,
  until_at   timestamptz not null default now()
);
create index if not exists virtual_name_log_idx on public.virtual_name_log (virtual_id, until_at);
alter table public.virtual_name_log enable row level security;
drop policy if exists virtual_name_log_read on public.virtual_name_log;
create policy virtual_name_log_read on public.virtual_name_log for select to anon, authenticated using (true);
revoke insert, update, delete, truncate on public.virtual_name_log from anon, authenticated;
grant select on public.virtual_name_log to anon, authenticated, service_role;

create or replace function public._virtual_name_logged() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.virtual_name_log (virtual_id, nickname) values (old.id, old.nickname);
  return null;
end $$;
revoke all on function public._virtual_name_logged() from public, anon, authenticated;
drop trigger if exists virtual_name_logged on public.virtual_players;
create trigger virtual_name_logged after update of nickname on public.virtual_players
  for each row when (old.nickname is distinct from new.nickname) execute function public._virtual_name_logged();

create or replace function public._virtual_new_name(p_id uuid) returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  g text; pool text[]; nn text; i int;
  fpool text[] := array['Malika','Dilnoza','Shahzoda','Madina','Nilufar','Sabina','Kamola','Dildora','Ziyoda','Munisa','Feruza','Gavhar','Laylo','Nodira','Shoira','Yulduz','Zilola','Mohinur','Hilola','Sitora','Charos','Nargiza','Durdona','Oydin','Rayhona','Sevara','Umida','Xurshida','Lobar','Barno','Sevinch','Gulnora','Iroda','Kumush','Maftuna','Muslima','Mushtariy','Nozima','Ozoda','Parizoda','Robiya','Ruxshona','Saida','Shahnoza','Zarina','Zuhra','Asal','Aziza','Dilfuza','Farangiz'];
  mpool text[] := array['Javohir','Sardorbek','Jasur','Bekzod','Doston','Shoxrux','Ulugbek','Farrux','Akmal','Bobur','Islom','Temur','Otabek','Sherzod','Nodirbek','Asadbek','Mirzo','Abbos','Diyor','Elyor','Komil','Rustam','Sanjar','Zafar','Behruz','Firdavs','Ibrohim','Lochin','Muhammadali','Oybek','Aziz','Kamron','Sardor','Anvar','Alisher','Baxtiyor','Davron','Eldor','Husan','Ilhom','Jamshid','Laziz','Mansur','Murod','Nurbek','Ravshan','Samandar','Shahboz','Umid','Xurshid'];
  xpool text[] := array['Shatranjchi','Damkachi','Taxta_ustasi','Qora_dona','Oq_dona','Strateg','Yulduzcha','Shamol','Chaqmoq','Lochin_uz','Burgut','Toshkent_01','Samarqand','Andijon_07','Fargona_15','Buxoro_20','Namangan_50','Xorazm_90','Sokin','Usta','Qoplon','Sher_yurak','Bo_ron','Tezkor','Sarbon'];
begin
  select gender into g from public.virtual_players where id = p_id;
  pool := case g when 'f' then fpool when 'm' then mpool else xpool end;
  for i in 0 .. 5 loop      -- first the plain names, then with a number
    select c.n into nn
      from (select p || case when i = 0 then '' else '_' || lpad((1 + floor(random() * 99))::int::text, 2, '0') end as n from unnest(pool) p) c
     where not exists (select 1 from public.virtual_players v where lower(v.nickname) = lower(c.n))
       and not exists (select 1 from public.profiles p where lower(p.username) = lower(c.n))
       and not exists (select 1 from (select l.nickname from public.virtual_name_log l where l.virtual_id = p_id order by l.id desc limit 10) o
                        where lower(o.nickname) = lower(c.n))
     order by random() limit 1;
    if nn is not null then return nn; end if;
  end loop;
  return null;              -- nothing free: keep the old name, try again next minute
end $$;
revoke all on function public._virtual_new_name(uuid) from public, anon, authenticated;

create or replace function public.virtual_rename_tick() returns int
language plpgsql security definer set search_path = public as $$
declare r record; nn text; n int := 0;
begin
  for r in
    select v.id from public.virtual_players v
     where v.games_since_rename >= 5
       and not exists (select 1 from public.matches m where m.virtual_id = v.id
                        and (m.status = 'active' or m.ended_at > now() - interval '1 minute'))
     for update skip locked
  loop
    nn := public._virtual_new_name(r.id);
    if nn is null then continue; end if;
    update public.virtual_players set nickname = nn, games_since_rename = 0 where id = r.id;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.virtual_rename_tick() from public, anon, authenticated;

create index if not exists matches_virtual_idx on public.matches (virtual_id, created_at desc) where virtual_id is not null;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('dameo-virtual-rename', '* * * * *', 'select public.virtual_rename_tick()');
  end if;
end $$;

/* ================================================================= 3) past games keep the name of that time (0017 view + the log) */
create or replace view public.match_view with (security_invoker = true) as
  select m.id,
         case when auth.uid() in (m.white_id, m.black_id) then m.code end as code,
         m.white_id, m.black_id, m.status, m.result, m.result_reason, m.rated, m.move_count, m.created_at,
         wp.username as white_name, wp.rating as white_rating,
         coalesce(bp.username,
                  (select l.nickname from public.virtual_name_log l
                    where l.virtual_id = m.virtual_id and l.until_at > m.created_at order by l.until_at limit 1),
                  vp.nickname, case when m.vs_bot then 'DAMEO Bot' end) as black_name,
         coalesce(bp.rating, vp.rating, case when m.vs_bot then 1200 end) as black_rating,
         m.vs_bot, m.bot_level,
         m.time_control, m.white_ms, m.black_ms, m.turn_started_at, m.timeout_kind, clock_timestamp() as server_now,
         m.is_public,
         m.virtual_id, vp.avatar as virtual_avatar, vp.level as virtual_level, vp.style as virtual_style, m.bot_due_at, m.virtual_rematch
  from public.matches m
  join public.profiles wp on wp.id = m.white_id
  left join public.profiles bp on bp.id = m.black_id
  left join public.virtual_players vp on vp.id = m.virtual_id;

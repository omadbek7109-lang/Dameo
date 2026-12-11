-- DAMEO 0068: DAMEO Pass Season 02 "Winter City" (starts by itself on 13 Dec 2026, 00:00 Tashkent) + Rating Booster.
-- Built and tested in the beta (Beta_uchun) first. Safe to run before the season starts: Season 01 keeps its own rewards
-- and XP curve until its last minute; Season 02 picks its rows up automatically.
--  * pass_rewards gets a season column: a season uses the rows of the latest season defined up to it (02, 03, … reuse 02
--    until new rows are added). Season 01 rows stay as season 1.
--  * Season 02 XP curve is easier: steps 100 / 200 / 300 / 400 (total 4 900; Season 01 was 7 900).
--  * Rating Booster (Free Lv 3: +10% for 2 h, Premium Lv 3: +30% for 6 h): kept in the inventory 30 days, turned on by the
--    player; while it runs, the rating WON in a rated win is raised by its percent (losses are never touched).
--    XP boosters and rating boosters are separate: one of each can run at the same time.
--  * Event tickets 🎟 (Free Lv 6: 10, Premium Lv 4: 40) go to a new ticket wallet, event_tickets; the Event modes will spend them.
--  * Season 02 game items (Pass rewards only, not on sale): Wooden Frost board, Winter Castle board, Ice Crystal stones.

/* ================================================================= rewards per season */
alter table public.pass_rewards add column if not exists season int not null default 1;
alter table public.pass_rewards add column if not exists target text not null default 'xp';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'pass_rewards_target_chk') then
    alter table public.pass_rewards add constraint pass_rewards_target_chk check (target in ('xp', 'rating'));
  end if;
  if exists (select 1 from pg_constraint where conname = 'pass_rewards_pkey'
               and pg_get_constraintdef(oid) = 'PRIMARY KEY (level, track)') then
    alter table public.pass_rewards drop constraint pass_rewards_pkey;
    alter table public.pass_rewards add constraint pass_rewards_pkey primary key (season, level, track);
  end if;
end $$;

-- Season 02 gives Event tickets (kind 'currency', value 'ticket', amount = how many)
alter table public.pass_rewards drop constraint if exists pass_rewards_kind_check;
alter table public.pass_rewards add constraint pass_rewards_kind_check
  check (kind in ('coins', 'item', 'xp_boost', 'box', 'currency', 'perk', 'emoji', 'frame', 'background', 'badge', 'title', 'combo', 'victory'));

/* ================================================================= Event ticket wallet (🎟) */
-- Filled by DAMEO Pass rewards now; the Event modes (coming next) spend from it. Only the server changes it.
create table if not exists public.event_tickets (
  user_id    uuid primary key references public.profiles(id) on delete cascade,
  tickets    int not null default 0 check (tickets >= 0),
  updated_at timestamptz not null default now()
);
alter table public.event_tickets enable row level security;
drop policy if exists event_tickets_own on public.event_tickets;
create policy event_tickets_own on public.event_tickets for select to authenticated using (user_id = auth.uid());
revoke all on public.event_tickets from anon;
revoke insert, update, delete on public.event_tickets from authenticated;
grant select on public.event_tickets to authenticated;

create or replace function public._tickets_add(p_uid uuid, p_n int) returns int
language sql security definer set search_path = public as $$
  insert into public.event_tickets as t (user_id, tickets) values (p_uid, greatest(p_n, 0))
  on conflict (user_id) do update set tickets = t.tickets + greatest(p_n, 0), updated_at = now()
  returning tickets
$$;
revoke all on function public._tickets_add(uuid, int) from public, anon, authenticated;

-- which season's rows a season uses (the latest one defined up to it)
create or replace function public._pass_reward_season(p_season int) returns int
language sql stable security definer set search_path = public as $$
  select coalesce((select max(r.season) from public.pass_rewards r where r.season <= p_season), 1)
$$;
revoke all on function public._pass_reward_season(int) from public, anon, authenticated;

insert into public.pass_rewards (season, level, track, kind, value, fallback_coins, days, hours, keep_days, min_coins, max_coins, amount, pool,
                                 rarity, label_uz, label_en, art, note_uz, note_en, target)
values
  (2,1,'free','coins','50',0,0,0,0,0,0,0,null,'common','50 Dameo Coin','50 Dameo Coins','pass/s2-coins.webp',null,null,'xp'),
  (2,2,'free','emoji','em-s2-flake',0,0,0,0,0,0,0,null,'common','Qor parchasi','Snowflake','pass/s2-st-flake.webp','Stiker-emoji — ism yoningizda ko''rinadi','Sticker emoji — shown next to your name','xp'),
  (2,3,'free','xp_boost','10',0,0,2,30,0,0,0,null,'common','Reyting Booster +10% (2 soat)','Rating Booster +10% (2 hours)','pass/s2-xp.webp','Inventarga tushadi: 30 kun ichida xohlagan paytda yoqing, 2 soat har bir reytingli g''alabada reyting +10%','Goes to your inventory: turn it on any time within 30 days, +10% rating on every rated win for 2 hours','rating'),
  (2,4,'free','coins','75',0,0,0,0,0,0,0,null,'common','75 Dameo Coin','75 Dameo Coins','pass/s2-bag.webp',null,null,'xp'),
  (2,5,'free','frame','f-s2-ice',0,0,0,0,0,0,0,null,'rare','Muzli ramka','Ice Frame','pass/s2-f-ice.webp','Avatar ramkasi: muz va qor','Avatar frame: ice and snow','xp'),
  (2,6,'free','currency','ticket',0,0,0,0,0,0,10,null,'rare','10 ta Event chipta','10 Event tickets','pass/s2-ticket.webp','Event o''yinlari uchun chipta: Hamma damka, Teskari, Bomb, Fog, Savolli shashka va boshqalar','Tickets for Event games: All Kings, Reverse, Bomb, Fog, Quiz Checkers and more','xp'),
  (2,7,'free','emoji','em-s2-snowman',0,0,0,0,0,0,0,null,'rare','Qor odam','Snowman','pass/s2-st-snowman.webp','Stiker-emoji — ism yoningizda ko''rinadi','Sticker emoji — shown next to your name','xp'),
  (2,8,'free','coins','100',0,0,0,0,0,0,0,null,'common','100 Dameo Coin','100 Dameo Coins','pass/s2-coins.webp',null,null,'xp'),
  (2,9,'free','background','bg-s2-night',0,0,0,0,0,0,0,null,'rare','Qishki tun','Winter Night','pass/s2-bg-night.webp','Profil foni: muzlagan daryo, tog''lar va qal''a','Profile background: frozen river, mountains and a castle','xp'),
  (2,10,'free','xp_boost','15',0,0,3,30,0,0,0,null,'rare','XP Booster +15% (3 soat)','XP Booster +15% (3 hours)','pass/s2-xp.webp','Inventarga tushadi: 30 kun ichida xohlagan paytda yoqing, 3 soat har bir o''yin XP''si +15%','Goes to your inventory: turn it on any time within 30 days, +15% XP per game for 3 hours','xp'),
  (2,11,'free','emoji','em-s2-tree',0,0,0,0,0,0,0,null,'rare','Archa','Christmas Tree','pass/s2-st-tree.webp','Stiker-emoji — ism yoningizda ko''rinadi','Sticker emoji — shown next to your name','xp'),
  (2,12,'free','coins','125',0,0,0,0,0,0,0,null,'rare','125 Dameo Coin','125 Dameo Coins','pass/s2-coins.webp',null,null,'xp'),
  (2,13,'free','title','t-winter',0,7,0,0,0,0,0,null,'epic','Winter Player','Winter Player','pass/s2-t-winter.webp','7 kunlik qishki unvon','7-day winter title','xp'),
  (2,14,'free','box','box-mystery',0,0,0,0,150,500,0,null,'epic','Sirli sovg''a','Mystery Gift','pass/s2-gift.webp','Sirli sovg''a · 150–500 coin','Mystery gift · 150–500 coins','xp'),
  (2,15,'free','coins','150',0,0,0,0,0,0,0,null,'rare','150 Dameo Coin','150 Dameo Coins','pass/s2-bag.webp',null,null,'xp'),
  (2,16,'free','perk','promo_s03',0,60,0,0,0,0,10,null,'rare','Season 03 chegirma','Season 03 discount','pass/s2-promo.webp','10% chegirma promo-kod','10% discount promo code','xp'),
  (2,17,'free','frame','f-s2-wood',0,0,0,0,0,0,0,null,'epic','Qishki fonar ramkasi','Winter Lantern Frame','pass/s2-f-wood.webp','Avatar ramkasi: qorli yog''och, fonar, archa va sharf','Avatar frame: snowy wood, a lantern, a pine and a scarf','xp'),
  (2,18,'free','item','s2-wood-board',600,0,0,0,0,0,0,null,'epic','Wooden Frost','Wooden Frost','pass/s2-board-wood.webp','O''yin doskasi · qorli yog''och ramka va muz kataklar, inventarga tushadi','Game board · snowy wooden frame and ice squares, goes to your inventory','xp'),
  (2,19,'free','coins','200',0,0,0,0,0,0,0,null,'rare','200 Dameo Coin','200 Dameo Coins','pass/s2-coins.webp',null,null,'xp'),
  (2,20,'free','badge','b-s2',0,0,0,0,0,0,0,null,'epic','Season 02 Member','Season 02 Member','pass/s2-b-s2.webp','Doimiy mavsum belgisi','Permanent season badge','xp'),
  (2,1,'elite','coins','300',0,0,0,0,0,0,0,null,'rare','300 Dameo Coin','300 Dameo Coins','pass/s2-coins.webp',null,null,'xp'),
  (2,2,'elite','item','s2-ice-stone',2500,0,0,0,0,0,0,null,'legendary','Muz billur donalar','Ice Crystal Stones','pass/s2-stones.webp','Premium dona skin · oq va ko''k muz donalar, damkada toj, inventarga tushadi','Premium piece skin · white and blue ice pieces, a crown on kings, goes to your inventory','xp'),
  (2,3,'elite','xp_boost','30',0,0,6,30,0,0,0,null,'epic','Reyting Booster +30% (6 soat)','Rating Booster +30% (6 hours)','pass/s2-xp.webp','Inventarga tushadi: 30 kun ichida xohlagan paytda yoqing, 6 soat har bir reytingli g''alabada reyting +30%','Goes to your inventory: turn it on any time within 30 days, +30% rating on every rated win for 6 hours','rating'),
  (2,4,'elite','currency','ticket',0,0,0,0,0,0,40,null,'epic','40 ta Event chipta','40 Event tickets','pass/s2-ticket.webp','Event o''yinlari uchun chipta: Hamma damka, Teskari, Bomb, Fog, Savolli shashka va boshqalar','Tickets for Event games: All Kings, Reverse, Bomb, Fog, Quiz Checkers and more','xp'),
  (2,5,'elite','background','bg-s2-castle',0,0,0,0,0,0,0,null,'legendary','Qishki qal''a','Winter Castle','pass/s2-bg-castle.webp','Premium profil foni: muz qal''a, fonarlar va bayroqlar','Premium profile background: the ice castle, lanterns and banners','xp'),
  (2,6,'elite','box','box-gold',0,0,0,0,200,500,0,null,'epic','Oltin sovg''a','Golden Gift','pass/s2-gift.webp','Tasodifiy sovg''a · 200–500 coin','Random gift · 200–500 coins','xp'),
  (2,7,'elite','frame','f-s2-crown',0,0,0,0,0,0,0,null,'legendary','Muz toji ramkasi','Ice Crown Frame','pass/s2-f-crown.webp','Avatar ramkasi: muz kristallardan toj','Avatar frame: a crown of ice crystals','xp'),
  (2,8,'elite','coins','500',0,0,0,0,0,0,0,null,'epic','500 Dameo Coin','500 Dameo Coins','pass/s2-bag.webp',null,null,'xp'),
  (2,9,'elite','emoji','em-s2-deer',0,0,0,0,0,0,0,null,'epic','Bug''u','Reindeer','pass/s2-st-deer.webp','Stiker-emoji — ism yoningizda ko''rinadi','Sticker emoji — shown next to your name','xp'),
  (2,10,'elite','title','t-iceking',0,30,0,0,0,0,0,null,'legendary','Ice King','Ice King','pass/s2-t-iceking.webp','30 kunlik maxsus unvon','30-day special title','xp'),
  (2,11,'elite','background','bg-s2-aurora',0,0,0,0,0,0,0,null,'legendary','Shimol yog''dusi','Northern Lights','pass/s2-bg-aurora.webp','Premium profil foni: shimol yog''dusi va muz qal''a','Premium profile background: the northern lights and the ice castle','xp'),
  (2,12,'elite','victory','v-fireworks',0,0,0,0,0,0,0,null,'legendary','Fişeyerk','Fireworks','pass/s2-fireworks.webp','G''alaba animatsiyasi: osmonda rang-barang fişeyerklar','Victory animation: colourful fireworks over the board','xp'),
  (2,13,'elite','box','box-epic',0,0,0,0,400,1000,0,null,'legendary','Oltin sandiq','Golden Chest','pass/s2-chest.webp','Katta sovg''a · 400–1000 coin','Big gift · 400–1000 coins','xp'),
  (2,14,'elite','emoji','em-s2-santa',0,0,0,0,0,0,0,null,'legendary','Oltin Qorbobo','Golden Santa','pass/s2-st-santa.webp','Stiker-emoji — ism yoningizda ko''rinadi','Sticker emoji — shown next to your name','xp'),
  (2,15,'elite','coins','700',0,0,0,0,0,0,0,null,'epic','700 Dameo Coin','700 Dameo Coins','pass/s2-coins.webp',null,null,'xp'),
  (2,16,'elite','frame','f-s2-king',0,0,0,0,0,0,0,null,'mythic','Qor qiroli ramkasi','Snow King Frame','pass/s2-f-king.webp','Eng oliy avatar ramkasi: oltin toj, muz va qor','The top avatar frame: a gold crown, ice and snow','xp'),
  (2,17,'elite','item','s2-castle-board',4000,0,0,0,0,0,0,null,'mythic','Winter Castle','Winter Castle','pass/s2-board-castle.webp','Premium o''yin doskasi · oltin toj, minoralar, fonarlar va muz qal''a, inventarga tushadi','Premium board · gold crown, towers, lanterns and an ice castle, goes to your inventory','xp'),
  (2,18,'elite','coins','1000',0,0,0,0,0,0,0,null,'legendary','1000 Dameo Coin','1000 Dameo Coins','pass/s2-bag.webp',null,null,'xp'),
  (2,19,'elite','combo','cb-ice',0,0,0,0,0,0,0,null,'mythic','Ice Strike','Ice Strike','pass/combo-ice.webp','Combo effekti · bir yurishda 2+ toshni ursangiz, muz portlashi','Combo effect · capture 2+ pieces in one move: an ice burst','xp'),
  (2,20,'elite','badge','b-s2-gold',0,0,0,0,0,0,0,null,'mythic','Season 02 Premium','Season 02 Premium','pass/s2-b-s2-gold.webp','Eksklyuziv doimiy belgi','Exclusive permanent badge','xp')
on conflict (season, level, track) do update set kind = excluded.kind, value = excluded.value, fallback_coins = excluded.fallback_coins,
  days = excluded.days, hours = excluded.hours, keep_days = excluded.keep_days, min_coins = excluded.min_coins, max_coins = excluded.max_coins,
  amount = excluded.amount, pool = excluded.pool, rarity = excluded.rarity, label_uz = excluded.label_uz, label_en = excluded.label_en,
  art = excluded.art, note_uz = excluded.note_uz, note_en = excluded.note_en, target = excluded.target;

/* ================================================================= Season 02 game items (inventory only: not on sale) */
insert into public.shop_items (slug, category_id, slot, collection, name_uz, name_en, desc_uz, desc_en, rarity, price, is_free, is_default,
                               active, retired, style, image_url, sort)
values
  ('s2-wood-board', 'boards', 'board', 'pass', 'Wooden Frost', 'Wooden Frost', 'DAMEO Pass · Season 02: qorli yog''och ramka, fonarlar, muz kataklar.',
   'DAMEO Pass · Season 02: snowy wooden frame, lanterns, ice squares.', 'epic', 0, false, false, true, true,
   '{"light":"#bad4fb","dark":"#034daf","edge":"#5a3a22","edge2":"#d9a44a","hl":"#ffcf6b","coord":"#e2ecff","lt":"s2-wood-l","dt":"s2-wood-d","fr":"s2-wood-frame","fi":[0.1616,0.146,0.8707,0.8339]}',
   'boards/s2-wood.webp', 910),
  ('s2-castle-board', 'boards', 'board', 'pass', 'Winter Castle', 'Winter Castle', 'DAMEO Pass · Season 02 Premium: oltin toj, minoralar, fonarlar va muz qal''a.',
   'DAMEO Pass · Season 02 Premium: gold crown, towers, lanterns and an ice castle.', 'mythic', 0, false, false, true, true,
   '{"light":"#b6d0fa","dark":"#044ab3","edge":"#3b2a7a","edge2":"#e0a52c","hl":"#ffd772","coord":"#e2ecff","lt":"s2-castle-l","dt":"s2-castle-d","fr":"s2-castle-frame","fi":[0.1468,0.1531,0.8566,0.8113]}',
   'boards/s2-castle.webp', 911),
  ('s2-ice-stone', 'stones', 'piece', 'pass', 'Muz billur donalar', 'Ice Crystal Stones', 'DAMEO Pass · Season 02 Premium: oq va ko''k muz donalar, damkada muz toj.',
   'DAMEO Pass · Season 02 Premium: white and blue ice pieces, an ice crown on kings.', 'legendary', 0, false, false, true, true,
   '{"w":{"c1":"#ffffff","c2":"#dbe7fb","c3":"#9fb6dc","ring":"rgba(190,220,255,.95)","pattern":"frost","po":0.55,"crown":"#e9f3ff","glow":"rgba(170,210,255,.55)"},"b":{"c1":"#5fb4ff","c2":"#1d63d8","c3":"#0a2f86","ring":"rgba(90,170,255,.95)","pattern":"frost","po":0.5,"crown":"#bfe3ff","glow":"rgba(60,140,255,.55)"}}',
   'pass/s2-stones.webp', 912)
on conflict (slug) do update set name_uz = excluded.name_uz, name_en = excluded.name_en, desc_uz = excluded.desc_uz, desc_en = excluded.desc_en,
  style = excluded.style, image_url = excluded.image_url, rarity = excluded.rarity, collection = 'pass', retired = true, active = true;

/* ================================================================= XP curve per season */
-- Season 01: 2–5: 100, 6–10: 250, 11–15: 450, 16–20: 800 (7 900). Season 02+: 100 / 200 / 300 / 400 (4 900).
create or replace function public._pass_level_xp(p_level int, p_season int) returns int
language sql immutable set search_path = public as $$
  select case when p_level <= 1 then 0 else
    (select sum(case when p_season <= 1 then (case when n <= 5 then 100 when n <= 10 then 250 when n <= 15 then 450 else 800 end)
                     else (case when n <= 5 then 100 when n <= 10 then 200 when n <= 15 then 300 else 400 end) end)::int
       from generate_series(2, least(p_level, 20)) n) end
$$;
create or replace function public._pass_level(p_xp int, p_season int) returns int
language sql immutable set search_path = public as $$
  select coalesce(max(l), 1) from generate_series(1, 20) l where public._pass_level_xp(l, p_season) <= p_xp
$$;
-- the one-argument versions follow the season running now
create or replace function public._pass_level_xp(p_level int) returns int
language sql stable set search_path = public as $$ select public._pass_level_xp(p_level, (select n from public._pass_season())) $$;
create or replace function public._pass_level(p_xp int) returns int
language sql stable set search_path = public as $$ select public._pass_level(p_xp, (select n from public._pass_season())) $$;

/* ================================================================= boosters: XP or rating */
alter table public.pass_boosts add column if not exists target text not null default 'xp';
alter table public.pass_booster_store add column if not exists target text not null default 'xp';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'pass_boosts_target_chk') then
    alter table public.pass_boosts add constraint pass_boosts_target_chk check (target in ('xp', 'rating'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'pass_booster_store_target_chk') then
    alter table public.pass_booster_store add constraint pass_booster_store_target_chk check (target in ('xp', 'rating'));
  end if;
end $$;

-- percent of the rating booster running for a player at a moment (0 = none)
create or replace function public._rating_boost_pct(p_uid uuid, p_at timestamptz default now()) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(max(bo.pct), 0)::int from public.pass_boosts bo
   where bo.user_id = p_uid and bo.target = 'rating' and bo.starts <= p_at and bo.ends > p_at
$$;
revoke all on function public._rating_boost_pct(uuid, timestamptz) from public, anon, authenticated;

/* ================================================================= functions (0041 versions, changed where noted) */
-- 0068: only XP boosters raise XP (rating boosters never do)
create or replace function public._pass_xp(p_uid uuid, out total int, out today int, out lines json)
language plpgsql stable security definer set search_path = public as $$
declare s public.pass_settings; sn record; d date := public._pass_day(); d0 date; d1 date;
begin
  select * into s from public.pass_settings where id;
  select * into sn from public._pass_season();
  d0 := (sn.t0 at time zone 'Asia/Tashkent')::date;
  d1 := (sn.t1 at time zone 'Asia/Tashkent')::date;
  with mine as (
    select m.ended_at as ts, m.result, m.white_id, m.black_id, m.virtual_id, m.rated, m.vs_bot, m.move_count
      from public.matches m
     where m.status = 'finished' and m.white_id = p_uid and m.ended_at >= sn.t0 and m.ended_at < sn.t1
    union all
    select m.ended_at, m.result, m.white_id, m.black_id, m.virtual_id, m.rated, m.vs_bot, m.move_count
      from public.matches m
     where m.status = 'finished' and m.black_id = p_uid and m.white_id is distinct from p_uid
       and m.ended_at >= sn.t0 and m.ended_at < sn.t1
  ), live as (       -- rated games: people and virtual opponents
    select x.ts, (x.ts at time zone 'Asia/Tashkent')::date as day,
           case when x.white_id = p_uid then coalesce(x.black_id::text, x.virtual_id::text, 'bot') else x.white_id::text end as opp,
           ((x.result = 'white' and x.white_id = p_uid) or (x.result = 'black' and x.black_id = p_uid)) as won
      from mine x
     where x.rated and x.move_count >= s.min_moves
  ), live_o as (     -- at most N a day against the same opponent
    select l.*, row_number() over (partition by l.day, l.opp order by l.ts) as k from live l
  ), live_c as (
    select l.*, row_number() over (partition by l.day order by l.ts) as rn from live_o l where l.k <= s.same_opp_per_day
  ), bot as (        -- practice bot (the player is always White there)
    select x.ts, (x.ts at time zone 'Asia/Tashkent')::date as day, (x.result = 'white') as won,
           row_number() over (partition by (x.ts at time zone 'Asia/Tashkent')::date order by x.ts) as rn
      from mine x
     where x.vs_bot and x.virtual_id is null and not x.rated and x.white_id = p_uid and x.move_count >= s.min_moves
  ), bot_c as (
    select b.*, row_number() over (partition by b.day, b.won order by b.ts) as wn from bot b where b.rn <= s.bot_games_per_day
  ), refs as (
    select f.created_at as ts, (f.created_at at time zone 'Asia/Tashkent')::date as day,
           row_number() over (partition by (f.created_at at time zone 'Asia/Tashkent')::date order by f.created_at, f.id) as rn
      from public.referrals f
     where f.inviter_id = p_uid and f.created_at >= sn.t0 and f.created_at < sn.t1
  ), ev as (         -- events with a time (boosters apply to these)
    select day, ts, 'live_game'::text as source, s.xp_live_game as xp from live_c where rn <= s.live_per_day
    union all select day, ts, 'live_win', s.xp_live_win from live_c where won
    union all select day, ts, 'bot_game', s.xp_bot_game from bot_c
    union all select day, ts, 'bot_win', s.xp_bot_win from bot_c where won and wn <= s.bot_wins_per_day
    union all select w.day, min(w.ts), 'first_win', s.xp_first_win
                from (select day, ts from live_c where won union all select day, ts from bot_c where won) w group by w.day
    union all select day, ts, 'referral', s.xp_referral from refs where rn <= s.referrals_per_day
  ), evb as (        -- the strongest booster running at that moment adds its percent (no stacking)
    select e.day, e.source,
           e.xp + (e.xp * coalesce((select max(bo.pct) from public.pass_boosts bo
                                     where bo.user_id = p_uid and bo.target = 'xp' and bo.starts <= e.ts and bo.ends > e.ts), 0)) / 100 as xp
      from ev e
  ), ci as (
    select c.day, row_number() over (order by c.day) as i
      from public.pass_checkins c where c.user_id = p_uid and c.day >= d0 and c.day < d1
  ), ci_run as (     -- position inside a run of days in a row
    select day, row_number() over (partition by day - i::int order by day) as run from ci
  ), mc as (
    select x.mission, x.period::date as day
      from public.mission_claims x
     where x.user_id = p_uid and x.mission like 'd\_%' and x.period ~ '^\d{4}-\d{2}-\d{2}$'
       and x.period >= d0::text and x.period < d1::text
  ), src as (
    select day, source, count(*)::int as cnt, sum(xp)::int as xp from evb group by day, source
    union all select day, 'checkin', 1, s.xp_checkin from ci_run
    union all select day, 'streak', 1, s.xp_streak from ci_run where run % 7 = 0
    union all select day, 'mission', count(*)::int, count(*)::int * s.xp_mission from mc where mission <> 'd_bonus' group by day
    union all select day, 'mission_bonus', 1, s.xp_mission_bonus from mc where mission = 'd_bonus'
  )
  select coalesce(sum(src.xp), 0)::int,
         coalesce(sum(src.xp) filter (where src.day = d), 0)::int,
         coalesce(json_agg(json_build_object('source', src.source, 'count', src.cnt, 'xp', src.xp)) filter (where src.day = d), '[]'::json)
    into total, today, lines
    from src;
end $$;
revoke all on function public._pass_xp(uuid) from public, anon, authenticated;
-- 0068: the rewards of the season running; the rating booster running
create or replace function public.pass_me() returns json
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid(); sn record; x record; s public.pass_settings; d date := public._pass_day();
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select * into s from public.pass_settings where id;
  select * into sn from public._pass_season();
  select * into x from public._pass_xp(uid);
  return json_build_object(
    'season', sn.n,
    'season_start', (extract(epoch from sn.t0) * 1000)::bigint,
    'season_end', (extract(epoch from sn.t1) * 1000)::bigint,
    'xp', x.total,
    'today', json_build_object('total', x.total, 'today', x.today, 'capped', false, 'todayLines', x.lines),
    'boost_today', coalesce((select max(bo.pct) from public.pass_boosts bo where bo.user_id = uid and bo.target = 'xp' and bo.starts <= now() and bo.ends > now()), 0),
    'boost_rating', public._rating_boost_pct(uid),
    'elite', exists (select 1 from public.pass_elite e where e.user_id = uid and e.season = sn.n),
    'price', json_build_object('som', s.price_som, 'stars', s.price_stars, 'starsBefore', s.price_stars_before),
    'checked_in', exists (select 1 from public.pass_checkins c where c.user_id = uid and c.day = d),
    'claims', coalesce((select json_agg(c.track || ':' || c.level) from public.pass_claims c where c.user_id = uid and c.season = sn.n), '[]'::json),
    'owned', coalesce((select json_agg(json_build_object('id', c.id, 'kind', c.kind, 'season', c.season,
                         'until', case when c.until is null then null else (extract(epoch from c.until) * 1000)::bigint end))
                         from public.pass_cosmetics c where c.user_id = uid and (c.until is null or c.until > now())), '[]'::json),
    'equipped', public._pass_worn(uid),
    'balance', coalesce((select w.balance from public.user_wallets w where w.user_id = uid), 0),
    'rewards', (select json_agg(row_to_json(r) order by r.level, r.track) from public.pass_rewards r where r.season = public._pass_reward_season(sn.n)),
    'perks', coalesce((select json_agg(json_build_object('id', p.perk, 'amount', p.amount, 'until', (extract(epoch from p.ends) * 1000)::bigint))
                         from public.pass_perks p where p.user_id = uid and p.ends > now()), '[]'::json));
end $$;
revoke all on function public.pass_me() from public, anon;
grant execute on function public.pass_me() to authenticated;
-- 0068: the rows of the season running, its XP curve, rating boosters
create or replace function public.pass_claim(p_level int, p_track text) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); sn record; rw public.pass_rewards; lvl int; elite boolean;
        coins int := 0; item text; cosmetic text; boost int := 0; bal bigint; v_until timestamptz; slug text; tk int;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if public._is_banned(uid) then raise exception 'account restricted'; end if;
  select * into sn from public._pass_season();
  perform pg_advisory_xact_lock(hashtextextended('pass:' || uid::text || ':' || sn.n, 0));   -- double taps, two devices
  select * into rw from public.pass_rewards where season = public._pass_reward_season(sn.n) and level = p_level and track = p_track;
  if not found then return json_build_object('ok', false, 'error', 'unknown'); end if;
  if exists (select 1 from public.pass_claims c where c.user_id = uid and c.season = sn.n and c.level = p_level and c.track = p_track) then
    return json_build_object('ok', false, 'error', 'already');
  end if;
  lvl := public._pass_level((select total from public._pass_xp(uid)), sn.n);
  if p_level > lvl then return json_build_object('ok', false, 'error', 'locked'); end if;
  elite := exists (select 1 from public.pass_elite e where e.user_id = uid and e.season = sn.n);
  if p_track = 'elite' and not elite then return json_build_object('ok', false, 'error', 'elite'); end if;

  if rw.kind = 'coins' then
    coins := rw.value::int;
  elsif rw.kind = 'box' then
    if rw.pool is not null then      -- a chest with game items: a random one not owned yet
      for slug in select btrim(x) from unnest(string_to_array(rw.pool, ',')) x order by random() loop
        if public._pass_grant_item(uid, slug) then item := slug; exit; end if;
      end loop;
    end if;
    if item is null then
      coins := rw.min_coins + floor(random() * (greatest(rw.max_coins, rw.min_coins) - rw.min_coins + 1))::int;
    end if;
  elsif rw.kind = 'item' then
    if public._pass_grant_item(uid, rw.value) then item := rw.value; else coins := rw.fallback_coins; end if;
  elsif rw.kind = 'currency' then   -- 0068: Event tickets go to the ticket wallet
    if rw.value = 'ticket' then tk := public._tickets_add(uid, rw.amount); end if;
  elsif rw.kind = 'perk' then
    insert into public.pass_perks (user_id, perk, amount, ends)
    values (uid, rw.value, greatest(rw.amount, 1), now() + make_interval(days => greatest(rw.days, 1)));
  elsif rw.kind = 'xp_boost' then
    boost := rw.value::int;
    if rw.keep_days > 0 and rw.hours > 0 then      -- kept in the inventory, turned on by the player
      insert into public.pass_booster_store (user_id, pct, hours, expires, label_uz, label_en, target)
      values (uid, boost, rw.hours, now() + make_interval(days => rw.keep_days), rw.label_uz, rw.label_en, rw.target);
    else
      insert into public.pass_boosts (user_id, pct, starts, ends, target)
      values (uid, boost, now(), now() + case when rw.hours > 0 then make_interval(hours => rw.hours) else make_interval(days => greatest(rw.days, 1)) end, rw.target);
    end if;
  else
    cosmetic := rw.kind;
    v_until := case when rw.days > 0 then now() + make_interval(days => rw.days) end;
    insert into public.pass_cosmetics (user_id, kind, id, season, until)
    select uid, rw.kind, btrim(x), sn.n, v_until from unnest(string_to_array(rw.value, ',')) x     -- emoji packs: several ids
    on conflict (user_id, kind, id) do update
      set until = case when public.pass_cosmetics.until is null or excluded.until is null then null
                       else greatest(public.pass_cosmetics.until, excluded.until) end;
    if rw.kind <> 'combo' then                                                                   -- the first of a kind is worn
      insert into public.pass_equipped (user_id, kind, id) values (uid, rw.kind, btrim(split_part(rw.value, ',', 1)))
      on conflict (user_id, kind) do nothing;
    end if;
  end if;
  insert into public.pass_claims (user_id, season, level, track, coins, item) values (uid, sn.n, p_level, p_track, coins, item);
  if coins > 0 then
    bal := public._wallet_apply(uid, coins, 'reward', 'pass', p_track || ':' || p_level,
                                'pass:' || sn.n || ':' || p_track || ':' || p_level, 'DAMEO Pass season ' || sn.n, null);
  else
    select coalesce(w.balance, 0) into bal from public.user_wallets w where w.user_id = uid;
  end if;
  return json_build_object('ok', true, 'coins', coins, 'item', item, 'cosmetic', cosmetic, 'boost', boost, 'balance', coalesce(bal, 0), 'tickets', tk,
    'item_name_uz', (select i.name_uz from public.shop_items i where i.slug = item),
    'item_name_en', (select i.name_en from public.shop_items i where i.slug = item));
end $$;
revoke all on function public.pass_claim(int, text) from public, anon;
grant execute on function public.pass_claim(int, text) to authenticated;
-- 0068: each stored booster says what it boosts; the running XP and rating boosters
create or replace function public.pass_boosters() returns json
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  return json_build_object(
    'stored', coalesce((select json_agg(json_build_object('id', b.id::text, 'pct', b.pct, 'hours', b.hours,
                          'expires', (extract(epoch from b.expires) * 1000)::bigint, 'label_uz', b.label_uz, 'label_en', b.label_en, 'target', b.target) order by b.expires)
                          from public.pass_booster_store b where b.user_id = uid and b.used_at is null and b.expires > now()), '[]'::json),
    'active', (select json_build_object('pct', bo.pct, 'from', (extract(epoch from bo.starts) * 1000)::bigint, 'until', (extract(epoch from bo.ends) * 1000)::bigint, 'target', 'xp')
                 from public.pass_boosts bo where bo.user_id = uid and bo.target = 'xp' and bo.starts <= now() and bo.ends > now() order by bo.pct desc limit 1),
    'active_rating', (select json_build_object('pct', bo.pct, 'from', (extract(epoch from bo.starts) * 1000)::bigint, 'until', (extract(epoch from bo.ends) * 1000)::bigint, 'target', 'rating')
                 from public.pass_boosts bo where bo.user_id = uid and bo.target = 'rating' and bo.starts <= now() and bo.ends > now() order by bo.pct desc limit 1));
end $$;
revoke all on function public.pass_boosters() from public, anon;
grant execute on function public.pass_boosters() to authenticated;
-- 0068: an XP booster and a rating booster can run at the same time (one of each)
create or replace function public.pass_booster_use(p_id bigint) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); b public.pass_booster_store; v_until timestamptz;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  perform pg_advisory_xact_lock(hashtextextended('passboost:' || uid::text, 0));
  select * into b from public.pass_booster_store where id = p_id and user_id = uid and used_at is null for update;
  if not found then return json_build_object('ok', false, 'error', 'not_found'); end if;
  if b.expires <= now() then return json_build_object('ok', false, 'error', 'expired'); end if;
  if exists (select 1 from public.pass_boosts bo where bo.user_id = uid and bo.target = b.target and bo.starts <= now() and bo.ends > now()) then
    return json_build_object('ok', false, 'error', 'active');
  end if;
  v_until := now() + make_interval(hours => b.hours);
  insert into public.pass_boosts (user_id, pct, starts, ends, target) values (uid, b.pct, now(), v_until, b.target);
  update public.pass_booster_store set used_at = now() where id = b.id;
  return json_build_object('ok', true, 'until', (extract(epoch from v_until) * 1000)::bigint, 'target', b.target);
end $$;
revoke all on function public.pass_booster_use(bigint) from public, anon;
grant execute on function public.pass_booster_use(bigint) to authenticated;
-- 0068: Rating Booster in rated wins (0066 version + the booster)
create or replace function public.apply_match_result(p_match uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  m public.matches%rowtype; w public.profiles%rowtype; b public.profiles%rowtype; v public.virtual_players%rowtype;
  ws numeric; wd int; bd int; vd int; d int; opp int; note text; pair_games int; src text; quit_side text; q int; bp int;
begin
  select * into m from public.matches where id = p_match for update;
  if not found or m.status <> 'finished' or m.rating_applied or not m.rated then return; end if;
  if m.black_id is null and m.virtual_id is null then return; end if;            -- old practice bot: never rated
  ws := case m.result when 'white' then 1 when 'draw' then 0.5 else 0 end;
  src := case when m.virtual_id is not null then 'virtual' else 'pvp' end;
  select * into w from public.profiles where id = m.white_id for update;
  if m.virtual_id is not null then
    select * into v from public.virtual_players where id = m.virtual_id for update;
  else
    select * into b from public.profiles where id = m.black_id for update;
    -- 0061: a player who resigned or let the clock run out before move 12 loses rating; the winner gets nothing
    if coalesce(m.move_count, 0) < 12 and m.result_reason = 'resign' and m.result in ('white', 'black') then
      quit_side := case when m.result = 'white' then 'black' else 'white' end;
      q := abs(public._elo_delta(0, 0, 0));
      if quit_side = 'white' then
        q := least(q, greatest(0, w.rating - 100));
        update public.profiles set rating = rating - q, rated_games = rated_games + 1, last_delta = -q, losses = losses + 1, current_streak = 0 where id = w.id;
        update public.profiles set rated_games = rated_games + 1, last_delta = 0, wins = wins + 1 where id = b.id;
        insert into public.rating_history (user_id, match_id, rating, source, delta) values (w.id, m.id, w.rating - q, src, -q), (b.id, m.id, b.rating, src, 0);
        update public.matches set rating_applied = true, white_delta = -q, black_delta = 0, rating_note = 'early-quit' where id = m.id;
      else
        q := least(q, greatest(0, b.rating - 100));
        update public.profiles set rating = rating - q, rated_games = rated_games + 1, last_delta = -q, losses = losses + 1, current_streak = 0 where id = b.id;
        update public.profiles set rated_games = rated_games + 1, last_delta = 0, wins = wins + 1 where id = w.id;
        insert into public.rating_history (user_id, match_id, rating, source, delta) values (b.id, m.id, b.rating - q, src, -q), (w.id, m.id, w.rating, src, 0);
        update public.matches set rating_applied = true, white_delta = 0, black_delta = -q, rating_note = 'early-quit' where id = m.id;
      end if;
      return;
    end if;
    -- the same pair: at most 5 rated games per 24 h
    select count(*) into pair_games from public.matches x
     where x.id <> m.id and x.rating_applied and coalesce(x.rating_note, 'short') = 'short' and x.result <> 'draw'
       and x.ended_at >= (date_trunc('day', now() at time zone 'Asia/Tashkent') at time zone 'Asia/Tashkent')
       and ((x.white_id = m.white_id and x.black_id = m.black_id) or (x.white_id = m.black_id and x.black_id = m.white_id));
    if pair_games >= 5 then note := 'pair-limit'; end if;
  end if;

  if note = 'pair-limit' then
    update public.matches set rating_applied = true, white_delta = 0, black_delta = 0, rating_note = note where id = m.id;
    return;
  end if;

  -- Elo (K = 40), one number for both sides: White gets d, Black (or the virtual player) gets −d
  d := public._elo_delta(ws, w.rating, coalesce(b.rating, v.rating));
  -- ended before 12 moves: nobody's rating changes (0045)
  if coalesce(m.move_count, 0) < 12 then
    note := 'short';
    d := 0;
  end if;
  -- the floor (100) keeps it zero-sum between players; virtual players' ratings are fixed (0066), so no limit there
  opp := coalesce(b.rating, v.rating);
  if d < 0 then
    d := greatest(d, least(0, 100 - w.rating));                                -- White can't drop below 100
  elsif d > 0 and v.id is null then
    d := least(d, greatest(0, opp - 100));                                     -- Black can't drop below 100
  end if;
  wd := d;
  -- 0068: Rating Booster — the winner's rating gain is raised by the percent of his running rating booster
  if wd > 0 and m.result = 'white' then
    bp := public._rating_boost_pct(w.id, coalesce(m.ended_at, now()));
    if bp > 0 then wd := wd + round(wd * bp / 100.0)::int; end if;
  end if;
  update public.profiles
     set rating = rating + wd, rated_games = rated_games + 1, last_delta = wd,
         wins = wins + (m.result = 'white')::int, losses = losses + (m.result = 'black')::int, draws = draws + (m.result = 'draw')::int,
         current_streak = case when m.result = 'white' then current_streak + 1 else 0 end,
         best_streak = greatest(best_streak, case when m.result = 'white' then current_streak + 1 else 0 end)
   where id = w.id;
  insert into public.rating_history (user_id, match_id, rating, source, delta) values (w.id, m.id, w.rating + wd, src, wd);

  if m.virtual_id is not null then
    bd := -d;   -- 0066: the virtual player's rating stays as set for its level (wins/losses still count)
  else
    bd := -d;
    if bd > 0 and m.result = 'black' then   -- 0068: Rating Booster for Black's win
      bp := public._rating_boost_pct(b.id, coalesce(m.ended_at, now()));
      if bp > 0 then bd := bd + round(bd * bp / 100.0)::int; end if;
    end if;
    update public.profiles
       set rating = rating + bd, rated_games = rated_games + 1, last_delta = bd,
           wins = wins + (m.result = 'black')::int, losses = losses + (m.result = 'white')::int, draws = draws + (m.result = 'draw')::int,
           current_streak = case when m.result = 'black' then current_streak + 1 else 0 end,
           best_streak = greatest(best_streak, case when m.result = 'black' then current_streak + 1 else 0 end)
     where id = b.id;
    insert into public.rating_history (user_id, match_id, rating, source, delta) values (b.id, m.id, b.rating + bd, src, bd);
  end if;

  update public.matches set rating_applied = true, white_delta = wd, black_delta = bd, rating_note = note where id = m.id;
  perform public._ach_check(w.id, m.id);
  if m.black_id is not null then perform public._ach_check(m.black_id, m.id); end if;
end $$;

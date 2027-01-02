-- DAMEO 0106 (Jan 2, 2027): DAMEO Pass Season 03 "Muz va Olov" rewards (Free = ice, Premium = fire), agreed with the owner in the beta.
-- Run BEFORE the season starts (3 Jan 2027, 00:00 Tashkent): until then Season 02 keeps its own rows; from that minute the
-- server reads these. Waiting for the owner's art: free 15 (ice background) and Premium 19 (the board) give coins for now.
-- Also: the "10% off Season 03" code of Season 02's free level 16 now really lowers the Stars price of Premium.
-- Additive: no balance, claim or inventory is touched. Safe to run twice.
insert into public.pass_rewards (season, level, track, kind, value, fallback_coins, days, hours, keep_days, min_coins, max_coins, amount, pool,
                                 rarity, label_uz, label_en, art, note_uz, note_en, target)
values
  (3,1,'free','coins','50',0,0,0,0,0,0,0,null,'common','50 Dameo Coin','50 Dameo Coins','pass/s3-coins-1.webp',null,null,'xp'),
  (3,2,'free','currency','ticket',0,0,0,0,0,0,2,null,'common','2 ta chipta','2 tickets','pass/s3-tickets-ice.webp','Event o''yinlari uchun chipta — balansingizga darrov qo''shiladi','Tickets for the Event games — added to your balance at once','xp'),
  (3,3,'free','emoji','em-s3-flake',0,0,0,0,0,0,0,null,'common','Muz kristali','Ice Crystal','pass/s3-em-flake.webp','Emoji — ism yoningizda ko''rinadi','Emoji — shown next to your name','xp'),
  (3,4,'free','coins','50',0,0,0,0,0,0,0,null,'common','50 Dameo Coin','50 Dameo Coins','pass/s3-coins-1.webp',null,null,'xp'),
  (3,5,'free','xp_boost','10',0,0,2,30,0,0,0,null,'common','Reyting +10% (2 soat)','Rating +10% (2 hours)','pass/s3-boost-ice.webp','Inventarga tushadi: 30 kun ichida xohlagan paytda yoqing, 2 soat har bir reytingli g''alabada reyting +10%','Goes to your inventory: turn it on any time within 30 days, +10% rating on every rated win for 2 hours','rating'),
  (3,6,'free','coins','100',0,0,0,0,0,0,0,null,'common','100 Dameo Coin','100 Dameo Coins','pass/s3-coins-2.webp',null,null,'xp'),
  (3,7,'free','currency','ticket',0,0,0,0,0,0,2,null,'common','2 ta chipta','2 tickets','pass/s3-tickets-ice.webp','Event o''yinlari uchun chipta — balansingizga darrov qo''shiladi','Tickets for the Event games — added to your balance at once','xp'),
  (3,8,'free','coins','100',0,0,0,0,0,0,0,null,'common','100 Dameo Coin','100 Dameo Coins','pass/s3-coins-2.webp',null,null,'xp'),
  (3,9,'free','emoji','em-s3-wolf',0,0,0,0,0,0,0,null,'rare','Muz bo''ri','Ice Wolf','pass/s3-em-wolf.webp','Emoji — ism yoningizda ko''rinadi','Emoji — shown next to your name','xp'),
  (3,10,'free','frame','f-s3-ice',0,0,0,0,0,0,0,null,'epic','Muz ramka','Ice Frame','pass/s3-f-ice.webp','Avatar ramkasi: muz kristallar va qor','Avatar frame: ice crystals and snow','xp'),
  (3,11,'free','coins','100',0,0,0,0,0,0,0,null,'common','100 Dameo Coin','100 Dameo Coins','pass/s3-coins-2.webp',null,null,'xp'),
  (3,12,'free','currency','ticket',0,0,0,0,0,0,3,null,'rare','3 ta chipta','3 tickets','pass/s3-tickets-ice.webp','Event o''yinlari uchun chipta — balansingizga darrov qo''shiladi','Tickets for the Event games — added to your balance at once','xp'),
  (3,13,'free','xp_boost','10',0,0,2,30,0,0,0,null,'rare','Reyting +10% (2 soat)','Rating +10% (2 hours)','pass/s3-boost-ice.webp','Inventarga tushadi: 30 kun ichida xohlagan paytda yoqing, 2 soat har bir reytingli g''alabada reyting +10%','Goes to your inventory: turn it on any time within 30 days, +10% rating on every rated win for 2 hours','rating'),
  (3,14,'free','coins','100',0,0,0,0,0,0,0,null,'common','100 Dameo Coin','100 Dameo Coins','pass/s3-coins-2.webp',null,null,'xp'),
  (3,15,'free','coins','100',0,0,0,0,0,0,0,null,'rare','100 Dameo Coin','100 Dameo Coins','pass/s3-coins-2.webp','Vaqtincha coin. Rasmi tayyor bo''lgach: Muzli tog'' foni','Coins for now. Once the art is ready: the Frozen Peaks background','xp'),
  (3,16,'free','coins','150',0,0,0,0,0,0,0,null,'rare','150 Dameo Coin','150 Dameo Coins','pass/s3-coins-3.webp',null,null,'xp'),
  (3,17,'free','currency','ticket',0,0,0,0,0,0,3,null,'rare','3 ta chipta','3 tickets','pass/s3-tickets-ice.webp','Event o''yinlari uchun chipta — balansingizga darrov qo''shiladi','Tickets for the Event games — added to your balance at once','xp'),
  (3,18,'free','xp_boost','10',0,0,2,30,0,0,0,null,'rare','Reyting +10% (2 soat)','Rating +10% (2 hours)','pass/s3-boost-ice.webp','Inventarga tushadi: 30 kun ichida xohlagan paytda yoqing, 2 soat har bir reytingli g''alabada reyting +10%','Goes to your inventory: turn it on any time within 30 days, +10% rating on every rated win for 2 hours','rating'),
  (3,19,'free','coins','200',0,0,0,0,0,0,0,null,'rare','200 Dameo Coin','200 Dameo Coins','pass/s3-coins-3.webp',null,null,'xp'),
  (3,20,'free','title','t-s3-ice',0,7,0,0,0,0,0,null,'epic','Muz sardori','Ice Captain','pass/s3-t-ice.webp','7 kunlik unvon','7-day title','xp'),
  (3,1,'elite','emoji','em-s3-fire',0,0,0,0,0,0,0,null,'epic','Olov','Fire','pass/s3-em-fire.webp','Emoji — ism yoningizda ko''rinadi','Emoji — shown next to your name','xp'),
  (3,2,'elite','coins','300',0,0,0,0,0,0,0,null,'rare','300 Dameo Coin','300 Dameo Coins','pass/s3-coins-4.webp',null,null,'xp'),
  (3,3,'elite','currency','ticket',0,0,0,0,0,0,5,null,'rare','5 ta chipta','5 tickets','pass/s3-tickets-fire.webp','Event o''yinlari uchun chipta — balansingizga darrov qo''shiladi','Tickets for the Event games — added to your balance at once','xp'),
  (3,4,'elite','xp_boost','30',0,0,6,30,0,0,0,null,'epic','Reyting +30% (6 soat)','Rating +30% (6 hours)','pass/s3-boost-fire.webp','Inventarga tushadi: 30 kun ichida xohlagan paytda yoqing, 6 soat har bir reytingli g''alabada reyting +30%','Goes to your inventory: turn it on any time within 30 days, +30% rating on every rated win for 6 hours','rating'),
  (3,5,'elite','frame','f-s3-lava',0,0,0,0,0,0,0,null,'legendary','Olov ramka','Lava Frame','pass/s3-f-lava.webp','Avatar ramkasi: yorilgan lava tosh va alanga','Avatar frame: cracked lava rock and flames','xp'),
  (3,6,'elite','coins','300',0,0,0,0,0,0,0,null,'rare','300 Dameo Coin','300 Dameo Coins','pass/s3-coins-4.webp',null,null,'xp'),
  (3,7,'elite','emoji','em-s3-phoenix',0,0,0,0,0,0,0,null,'legendary','Feniks','Phoenix','pass/s3-em-phoenix.webp','Emoji — ism yoningizda ko''rinadi','Emoji — shown next to your name','xp'),
  (3,8,'elite','currency','ticket',0,0,0,0,0,0,10,null,'epic','10 ta chipta','10 tickets','pass/s3-tickets-fire.webp','Event o''yinlari uchun chipta — balansingizga darrov qo''shiladi','Tickets for the Event games — added to your balance at once','xp'),
  (3,9,'elite','xp_boost','30',0,0,6,30,0,0,0,null,'epic','Reyting +30% (6 soat)','Rating +30% (6 hours)','pass/s3-boost-fire.webp','Inventarga tushadi: 30 kun ichida xohlagan paytda yoqing, 6 soat har bir reytingli g''alabada reyting +30%','Goes to your inventory: turn it on any time within 30 days, +30% rating on every rated win for 6 hours','rating'),
  (3,10,'elite','background','bg-s3-lava',0,0,0,0,0,0,0,null,'legendary','Lava vodiysi','Lava Valley','pass/s3-bg-lava.webp','Premium profil foni: lava daryosi va qizil oy','Premium profile background: a lava river and a red moon','xp'),
  (3,11,'elite','coins','500',0,0,0,0,0,0,0,null,'epic','500 Dameo Coin','500 Dameo Coins','pass/s3-coins-5.webp',null,null,'xp'),
  (3,12,'elite','currency','ticket',0,0,0,0,0,0,10,null,'epic','10 ta chipta','10 tickets','pass/s3-tickets-fire.webp','Event o''yinlari uchun chipta — balansingizga darrov qo''shiladi','Tickets for the Event games — added to your balance at once','xp'),
  (3,13,'elite','emoji','em-s3-dragon',0,0,0,0,0,0,0,null,'legendary','Olov ajdar','Fire Dragon','pass/s3-em-dragon.webp','Emoji — ism yoningizda ko''rinadi','Emoji — shown next to your name','xp'),
  (3,14,'elite','xp_boost','30',0,0,6,30,0,0,0,null,'epic','Reyting +30% (6 soat)','Rating +30% (6 hours)','pass/s3-boost-fire.webp','Inventarga tushadi: 30 kun ichida xohlagan paytda yoqing, 6 soat har bir reytingli g''alabada reyting +30%','Goes to your inventory: turn it on any time within 30 days, +30% rating on every rated win for 6 hours','rating'),
  (3,15,'elite','item','s3-ice-fire-stones',1000,0,0,0,0,0,0,null,'legendary','Muz va Olov donalari','Ice and Fire Stones','pass/s3-stones.webp','O''yin donalari: oqlar muz, qoralar lava, damkada katta toj. Olganingizda o''zi taqiladi','Game pieces: white is ice, black is lava, a big crown on kings. Put on at once','xp'),
  (3,16,'elite','coins','500',0,0,0,0,0,0,0,null,'epic','500 Dameo Coin','500 Dameo Coins','pass/s3-coins-5.webp',null,null,'xp'),
  (3,17,'elite','currency','ticket',0,0,0,0,0,0,15,null,'legendary','15 ta chipta','15 tickets','pass/s3-tickets-fire.webp','Event o''yinlari uchun chipta — balansingizga darrov qo''shiladi','Tickets for the Event games — added to your balance at once','xp'),
  (3,18,'elite','title','t-s3-fire',0,30,0,0,0,0,0,null,'legendary','Olov hukmdori','Lord of Fire','pass/s3-t-fire.webp','30 kunlik maxsus unvon','30-day special title','xp'),
  (3,19,'elite','coins','1000',0,0,0,0,0,0,0,null,'legendary','1000 Dameo Coin','1000 Dameo Coins','pass/s3-coins-5.webp','Vaqtincha coin. Rasmi tayyor bo''lgach: Muz va Olov doskasi','Coins for now. Once the art is ready: the Ice and Fire board','xp'),
  (3,20,'elite','frame','f-s3-wings',0,0,0,0,0,0,0,null,'mythic','Muz va Olov qanotlari','Wings of Ice and Fire','pass/s3-f-wings.webp','Eng oliy ramka: bir qanoti muz, biri olov. Faqat shu mavsum Premium''ida','The top frame: one wing of ice, one of fire. Only in this Premium Pass','xp')
on conflict (season, level, track) do update set kind = excluded.kind, value = excluded.value, fallback_coins = excluded.fallback_coins,
  days = excluded.days, hours = excluded.hours, keep_days = excluded.keep_days, min_coins = excluded.min_coins, max_coins = excluded.max_coins,
  amount = excluded.amount, pool = excluded.pool, rarity = excluded.rarity, label_uz = excluded.label_uz, label_en = excluded.label_en,
  art = excluded.art, note_uz = excluded.note_uz, note_en = excluded.note_en, target = excluded.target;

-- Premium 15: the piece set (Pass only, never on sale)
insert into public.shop_items (slug, category_id, slot, collection, name_uz, name_en, desc_uz, desc_en, rarity, price, is_free, is_default,
                               active, retired, style, image_url, sort)
values ('s3-ice-fire-stones', 'stones', 'piece', 'pass', 'Muz va Olov donalari', 'Ice and Fire Stones', 'DAMEO Pass · Season 03 Premium: oqlar muzdan, qoralar yorilgan lavadan, damkada katta toj.', 'DAMEO Pass · Season 03 Premium: white is ice, black is cracked lava, kings wear a big crown.', 'legendary', 0, false, false, true, true,
   '{"w":{"c1":"#eaf7ff","c2":"#8fcaf2","c3":"#4a9ad6","ring":"rgba(225,244,255,.55)","edge":"","glow":"rgba(120,200,255,.45)","tex":"s3-ice-fire-w","ktex":"s3-ice-fire-wk","mat":"ice"},"b":{"c1":"#4a4048","c2":"#241c22","c3":"#5a1e0c","ring":"rgba(255,130,50,.45)","edge":"","glow":"rgba(255,100,30,.5)","tex":"s3-ice-fire-b","ktex":"s3-ice-fire-bk","mat":"lava"}}'::jsonb, 'stones/s3-ice-fire.webp', 913)
on conflict (slug) do update set name_uz = excluded.name_uz, name_en = excluded.name_en, desc_uz = excluded.desc_uz, desc_en = excluded.desc_en,
  style = excluded.style, image_url = excluded.image_url, rarity = excluded.rarity, collection = 'pass', retired = true, active = true;


-- what Premium costs this player this season: a discount code 'promo_sNN' (kept as a perk) takes its percent off
create or replace function public._pass_stars(p_uid uuid, p_season int) returns int
language sql stable security definer set search_path = public as $$
  select greatest(1, round(s.price_stars * (100 - coalesce((select max(least(p.amount, 50)) from public.pass_perks p
           where p.user_id = p_uid and p.ends > now() and p.perk = 'promo_s' || lpad(p_season::text, 2, '0')), 0)) / 100.0)::int)
  from public.pass_settings s where s.id
$$;
revoke all on function public._pass_stars(uuid, int) from public, anon, authenticated;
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
    'price', json_build_object('som', s.price_som, 'stars', public._pass_stars(uid, sn.n),
      'starsBefore', case when public._pass_stars(uid, sn.n) < s.price_stars then s.price_stars else s.price_stars_before end),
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
create or replace function public.pass_order_create(p_user uuid) returns json
language plpgsql security definer set search_path = public as $$
declare s public.pass_settings; sn record; o public.pass_orders; tgid bigint;
begin
  if public._is_banned(p_user) then raise exception 'account restricted'; end if;
  select * into s from public.pass_settings where id;
  select * into sn from public._pass_season();
  if exists (select 1 from public.pass_elite e where e.user_id = p_user and e.season = sn.n) then raise exception 'already premium'; end if;
  if (select count(*) from public.pass_orders where user_id = p_user and created_at > now() - interval '10 minutes') >= 5 then
    raise exception 'too many orders';
  end if;
  select tg_id into tgid from public.profiles where id = p_user;
  insert into public.pass_orders (user_id, season, stars, tg_user_id) values (p_user, sn.n, public._pass_stars(p_user, sn.n), tgid) returning * into o;
  return json_build_object('order_id', o.id, 'stars', o.stars, 'season', o.season, 'season_end', sn.t1);
end $$;
notify pgrst, 'reload schema';

-- DAMEO 0080 (Dec 19, 2026): ❄️ Qishki yarmarka (Winter Fair) — 19 Dec 22:00 … 23 Dec 08:00 (Tashkent), then never sold again.
-- 3 stone sets (each comes with its board), 7 boards, 8 avatar frames; every one for Telegram Stars or DAMEO Coins.
--   coins: fair_buy (wallet + item in one transaction)
--   Stars: payments (action 'fair') → fair_order_create → invoice 'fr:<order>' → telegram-bot pre_checkout →
--          fair_payment_precheck → successful_payment → fair_payment_complete (the only place a Stars item is handed over)
-- Every sale (both ways) is one row of fair_orders. Stones and boards are shop items (category 'fair', worn with equip_item);
-- frames are pass_cosmetics (worn with pass_equip), so games, profiles and the rating show them like all others.
-- Additive: balances, inventories, ratings and other items are not touched. Safe to run twice.

create table if not exists public.fair_settings (
  id        boolean primary key default true check (id),
  starts_at timestamptz not null,
  ends_at   timestamptz not null,
  check (ends_at > starts_at)
);
insert into public.fair_settings (starts_at, ends_at) values ('2026-12-19 22:00+05', '2026-12-23 08:00+05')
on conflict (id) do update set starts_at = excluded.starts_at, ends_at = excluded.ends_at;

insert into public.shop_categories (id, name_uz, name_en, sort, visible) values ('fair', 'Qishki yarmarka', 'Winter Fair', 99, true)
on conflict (id) do nothing;
insert into public.shop_items (slug, category_id, slot, collection, name_uz, name_en, desc_uz, desc_en, rarity, price, style, image_url, sort) values
  ('wf-eye-stones', 'fair', 'piece', 'fair', 'Ajdar ko''zi', 'Dragon Eye', 'Tirik ko''zlar: yurilgan donaga qaraydi, navbatda qorachig''i kengayadi, urilganda yumiladi.', 'Living eyes: they follow the moved stone, widen on their turn and close when captured.', 'mythic', 13000, '{"w":{"c1":"#fff4e0","c2":"#e3c9a8","c3":"#b8741a","ring":"#c98a2b","tex":"st-eye-w","mat":"eyegold"},"b":{"c1":"#7d5aa0","c2":"#2a1b3a","c3":"#150c20","ring":"#4a2f66","tex":"st-eye-b","mat":"eyeviolet"}}'::jsonb, 'stones/wf-eye-card2.webp', 900),
  ('wf-deer-stones', 'fair', 'piece', 'fair', 'Qirol kiyiklar', 'Royal Deer', 'Boshini yurilgan tomonga buradi, iz qoldirib sakraydi, shoxi bilan uradi, damkada shoxlari yonadi.', 'They turn to the move, leap leaving hoof prints, strike with their antlers; a king has burning antlers.', 'legendary', 10000, '{"w":{"c1":"#f6ecd8","c2":"#d9b36a","c3":"#8a5a14","ring":"#c98a2b","tex":"st-deer-w","mat":"deergold"},"b":{"c1":"#5a6a92","c2":"#222c48","c3":"#131a30","ring":"#7f9cff","tex":"st-deer-b","mat":"deerblue"}}'::jsonb, 'stones/wf-deer-card.webp', 901),
  ('wf-snow-stones', 'fair', 'piece', 'fair', 'Qorbolalar', 'Snowmen', 'Boshini yurilgan tomonga buradi, yurganda sakraydi, urilganda erib ketadi, damkada shoh bo''ladi.', 'They turn their heads to the move, hop, melt when captured and become kings with a crown.', 'epic', 10000, '{"w":{"c1":"#ffffff","c2":"#e6dcc8","c3":"#b88a3a","ring":"#c98a2b","tex":"st-snow-w","mat":"snowgold"},"b":{"c1":"#3a62b8","c2":"#1a2340","c3":"#0b1024","ring":"#3f7bff","tex":"st-snow-b","mat":"snowblue"}}'::jsonb, 'stones/wf-snow-card2.webp', 902),
  ('wf-lion-board', 'fair', 'board', 'fair', 'Muz Sher', 'Ice Lion', '❄️ Qishki yarmarka: faqat 3 kun sotiladi, keyin hech qachon qaytmaydi.', '❄️ Winter Fair: on sale for 3 days only, never again after that.', 'mythic', 6000, '{"light":"#98c9f1","dark":"#024284","edge":"#024284","edge2":"#98c9f1","hl":"#ffcf6b","coord":"#e2ecff","lt":"wf-lion-l","dt":"wf-lion-d","gi":"wf-lion-g","fr":"wf-lion-cut","ba":"wf-lion-base","fi":[0.1536,0.1585,0.8477,0.8604]}'::jsonb, 'boards/wf-lion.webp', 903),
  ('wf-whale-board', 'fair', 'board', 'fair', 'Muz ostidagi Kit', 'Whale Under Ice', '❄️ Qishki yarmarka: faqat 3 kun sotiladi, keyin hech qachon qaytmaydi.', '❄️ Winter Fair: on sale for 3 days only, never again after that.', 'mythic', 6000, '{"light":"#76b6e3","dark":"#02447c","edge":"#02447c","edge2":"#76b6e3","hl":"#ffcf6b","coord":"#e2ecff","lt":"wf-whale-l","dt":"wf-whale-d","gi":"wf-whale-g","fr":"wf-whale-cut","ba":"wf-whale-base","fi":[0.121,0.1073,0.8819,0.8892]}'::jsonb, 'boards/wf-whale.webp', 904),
  ('wf-aurora-board', 'fair', 'board', 'fair', 'Shimoliy Toj', 'Aurora Crown', '❄️ Qishki yarmarka: faqat 3 kun sotiladi, keyin hech qachon qaytmaydi.', '❄️ Winter Fair: on sale for 3 days only, never again after that.', 'legendary', 6000, '{"light":"#d1c7e5","dark":"#280845","edge":"#280845","edge2":"#d1c7e5","hl":"#ffcf6b","coord":"#e2ecff","lt":"wf-aurora-l","dt":"wf-aurora-d","gi":"wf-aurora-g","fr":"wf-aurora-cut","ba":"wf-aurora-base","fi":[0.1367,0.1218,0.865,0.8607]}'::jsonb, 'boards/wf-aurora.webp', 905),
  ('wf-gold-board', 'fair', 'board', 'fair', 'Oltin Qish', 'Golden Winter', '❄️ Qishki yarmarka: faqat 3 kun sotiladi, keyin hech qachon qaytmaydi.', '❄️ Winter Fair: on sale for 3 days only, never again after that.', 'legendary', 6000, '{"light":"#e1bf9d","dark":"#282324","edge":"#282324","edge2":"#e1bf9d","hl":"#ffcf6b","coord":"#e2ecff","lt":"wf-gold-l","dt":"wf-gold-d","gi":"wf-gold-g","fr":"wf-gold-cut","ba":"wf-gold-base","fi":[0.1462,0.152,0.851,0.8661]}'::jsonb, 'boards/wf-gold.webp', 906),
  ('wf-stars-board', 'fair', 'board', 'fair', 'Yulduzli Tun', 'Starry Night', '❄️ Qishki yarmarka: faqat 3 kun sotiladi, keyin hech qachon qaytmaydi.', '❄️ Winter Fair: on sale for 3 days only, never again after that.', 'epic', 6000, '{"light":"#96a5cc","dark":"#0d1f56","edge":"#0d1f56","edge2":"#96a5cc","hl":"#ffcf6b","coord":"#e2ecff","lt":"wf-stars-l","dt":"wf-stars-d","gi":"wf-stars-g","fr":"wf-stars-cut","ba":"wf-stars-base","fi":[0.1218,0.1069,0.8805,0.8715]}'::jsonb, 'boards/wf-stars.webp', 907),
  ('wf-snow-board', 'fair', 'board', 'fair', 'Qor Parchasi', 'Snowflake', '❄️ Qishki yarmarka: faqat 3 kun sotiladi, keyin hech qachon qaytmaydi.', '❄️ Winter Fair: on sale for 3 days only, never again after that.', 'epic', 6000, '{"light":"#c0d8f4","dark":"#03428f","edge":"#03428f","edge2":"#c0d8f4","hl":"#ffcf6b","coord":"#e2ecff","lt":"wf-snow-l","dt":"wf-snow-d","gi":"wf-snow-g","fr":"wf-snow-cut","ba":"wf-snow-base","fi":[0.1326,0.1194,0.8673,0.8653]}'::jsonb, 'boards/wf-snow.webp', 908),
  ('wf-wood-board', 'fair', 'board', 'fair', 'Qishki Kulba', 'Winter Cabin', '❄️ Qishki yarmarka: faqat 3 kun sotiladi, keyin hech qachon qaytmaydi.', '❄️ Winter Fair: on sale for 3 days only, never again after that.', 'rare', 6000, '{"light":"#ab9780","dark":"#381f17","edge":"#381f17","edge2":"#ab9780","hl":"#ffcf6b","coord":"#e2ecff","lt":"wf-wood-l","dt":"wf-wood-d","gi":"wf-wood-g","fr":"wf-wood-cut","ba":"wf-wood-base","fi":[0.1439,0.1411,0.8574,0.8366]}'::jsonb, 'boards/wf-wood.webp', 909)
on conflict (slug) do update set name_uz = excluded.name_uz, name_en = excluded.name_en, desc_uz = excluded.desc_uz, desc_en = excluded.desc_en,
  rarity = excluded.rarity, price = excluded.price, style = excluded.style, image_url = excluded.image_url, sort = excluded.sort;

create table if not exists public.fair_offers (
  kind       text not null check (kind in ('piece', 'board', 'frame')),
  id         text not null,
  name_uz    text not null,
  name_en    text not null,
  stars      int  not null check (stars > 0),
  coins      int  not null check (coins > 0),
  with_board text references public.shop_items(slug),        -- a stone set comes with this board
  primary key (kind, id)
);
insert into public.fair_offers (kind, id, name_uz, name_en, stars, coins, with_board) values
  ('piece', 'wf-eye-stones', 'Ajdar ko''zi', 'Dragon Eye', 50, 13000, 'wf-gold-board'),
  ('piece', 'wf-deer-stones', 'Qirol kiyiklar', 'Royal Deer', 40, 10000, 'wf-lion-board'),
  ('piece', 'wf-snow-stones', 'Qorbolalar', 'Snowmen', 40, 10000, 'wf-wood-board'),
  ('board', 'wf-lion-board', 'Muz Sher', 'Ice Lion', 20, 6000, null),
  ('board', 'wf-whale-board', 'Muz ostidagi Kit', 'Whale Under Ice', 20, 6000, null),
  ('board', 'wf-aurora-board', 'Shimoliy Toj', 'Aurora Crown', 20, 6000, null),
  ('board', 'wf-gold-board', 'Oltin Qish', 'Golden Winter', 20, 6000, null),
  ('board', 'wf-stars-board', 'Yulduzli Tun', 'Starry Night', 20, 6000, null),
  ('board', 'wf-snow-board', 'Qor Parchasi', 'Snowflake', 20, 6000, null),
  ('board', 'wf-wood-board', 'Qishki Kulba', 'Winter Cabin', 20, 6000, null),
  ('frame', 'f-wf-lion', 'Muz Sher', 'Ice Lion', 20, 6000, null),
  ('frame', 'f-wf-phoenix', 'Muz Feniks', 'Ice Phoenix', 20, 6000, null),
  ('frame', 'f-wf-dragon', 'Muz Ajdar', 'Frost Dragon', 20, 6000, null),
  ('frame', 'f-wf-royal', 'Qirollik Qishi', 'Royal Winter', 20, 6000, null),
  ('frame', 'f-wf-wolves', 'Oy Bo''rilari', 'Moon Wolves', 20, 6000, null),
  ('frame', 'f-wf-butterfly', 'Kristal Kapalaklar', 'Crystal Butterflies', 20, 6000, null),
  ('frame', 'f-wf-icecrown', 'Muz Toj', 'Ice Crown', 20, 6000, null),
  ('frame', 'f-wf-santa', 'Qorbobo Gulchambari', 'Santa Wreath', 20, 6000, null)
on conflict (kind, id) do update set name_uz = excluded.name_uz, name_en = excluded.name_en, stars = excluded.stars, coins = excluded.coins, with_board = excluded.with_board;

create table if not exists public.fair_orders (
  id                         uuid primary key default gen_random_uuid(),
  user_id                    uuid not null references public.profiles(id) on delete cascade,
  kind                       text not null,
  item_id                    text not null,
  pay                        text not null check (pay in ('stars', 'coins')),
  stars                      int  not null default 0,
  coins                      int  not null default 0,
  status                     text not null default 'pending' check (status in ('pending', 'paid', 'refunded')),
  status_reason              text,
  tg_user_id                 bigint,
  telegram_payment_charge_id text unique,
  provider_payment_charge_id text,
  raw                        jsonb,
  created_at                 timestamptz not null default now(),
  paid_at                    timestamptz,
  foreign key (kind, item_id) references public.fair_offers(kind, id)
);
create index if not exists fair_orders_user_idx on public.fair_orders (user_id, created_at desc);
alter table public.fair_settings enable row level security;
alter table public.fair_offers enable row level security;
alter table public.fair_orders enable row level security;
revoke all on public.fair_settings, public.fair_offers, public.fair_orders from anon, authenticated;

-- is the fair open for this player (the owner may try buying before it opens)
create or replace function public._fair_open(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.fair_settings f where now() < f.ends_at
                   and (now() >= f.starts_at or exists (select 1 from public.profiles p where p.id = p_user and p.tg_id = 7550418397)));
$$;
create or replace function public._fair_owned(p_user uuid, p_kind text, p_id text) returns boolean
language sql stable security definer set search_path = public as $$
  select case when p_kind = 'frame' then exists (select 1 from public.pass_cosmetics c where c.user_id = p_user and c.kind = 'frame' and c.id = p_id and c.until is null)
              else exists (select 1 from public.user_inventory v where v.user_id = p_user and v.item_slug = p_id) end;
$$;
create or replace function public._fair_grant(p_user uuid, p_kind text, p_id text) returns void
language plpgsql security definer set search_path = public as $$
declare b text;
begin
  if p_kind = 'frame' then
    insert into public.pass_cosmetics (user_id, kind, id, season, until) values (p_user, 'frame', p_id, 0, null)
    on conflict (user_id, kind, id) do update set until = null;
    return;
  end if;
  insert into public.user_inventory (user_id, item_slug, source) values (p_user, p_id, 'purchase') on conflict do nothing;
  select with_board into b from public.fair_offers where kind = p_kind and id = p_id;
  if b is not null then insert into public.user_inventory (user_id, item_slug, source) values (p_user, b, 'purchase') on conflict do nothing; end if;
end $$;

-- what I own from the fair: ["piece:wf-eye-stones", …]
create or replace function public.fair_mine() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(o.kind || ':' || o.id), '[]'::json) from public.fair_offers o where public._fair_owned(auth.uid(), o.kind, o.id);
$$;

-- buy for coins
create or replace function public.fair_buy(p_kind text, p_id text) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); o public.fair_offers; ord uuid; bal bigint;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if public._is_banned(uid) then raise exception 'account restricted'; end if;
  select * into o from public.fair_offers where kind = p_kind and id = p_id;
  if not found then raise exception 'item not found'; end if;
  if not public._fair_open(uid) then raise exception 'fair closed'; end if;
  insert into public.user_wallets (user_id) values (uid) on conflict do nothing;
  perform 1 from public.user_wallets where user_id = uid for update;          -- one purchase at a time per player
  if public._fair_owned(uid, p_kind, p_id) then raise exception 'already owned'; end if;
  insert into public.fair_orders (user_id, kind, item_id, pay, coins, status, paid_at) values (uid, p_kind, p_id, 'coins', o.coins, 'paid', now()) returning id into ord;
  bal := public._wallet_apply(uid, -o.coins, 'purchase', 'fair', p_kind || ':' || p_id, 'fair:' || ord, o.name_en, null);
  perform public._fair_grant(uid, p_kind, p_id);
  return json_build_object('ok', true, 'balance', bal);
end $$;

-- buy for Stars
create or replace function public.fair_order_create(p_user uuid, p_kind text, p_id text) returns json
language plpgsql security definer set search_path = public as $$
declare o public.fair_offers; r public.fair_orders; tgid bigint;
begin
  if public._is_banned(p_user) then raise exception 'account restricted'; end if;
  select * into o from public.fair_offers where kind = p_kind and id = p_id;
  if not found then raise exception 'item not found'; end if;
  if not public._fair_open(p_user) then raise exception 'fair closed'; end if;
  if public._fair_owned(p_user, p_kind, p_id) then raise exception 'already owned'; end if;
  select tg_id into tgid from public.profiles where id = p_user;
  if (select count(*) from public.fair_orders where user_id = p_user and pay = 'stars' and created_at > now() - interval '10 minutes') >= 15 then
    raise exception 'too many orders';
  end if;
  insert into public.fair_orders (user_id, kind, item_id, pay, stars, tg_user_id) values (p_user, p_kind, p_id, 'stars', o.stars, tgid) returning * into r;
  return json_build_object('order_id', r.id, 'stars', r.stars, 'name_uz', o.name_uz, 'name_en', o.name_en, 'kind', o.kind,
                           'board_uz', (select name_uz from public.shop_items where slug = o.with_board),
                           'board_en', (select name_en from public.shop_items where slug = o.with_board));
end $$;

create or replace function public.fair_payment_precheck(p_order uuid, p_stars int, p_currency text, p_tg bigint) returns text
language plpgsql security definer set search_path = public as $$
declare r public.fair_orders;
begin
  select * into r from public.fair_orders where id = p_order and pay = 'stars';
  if not found then return 'order not found'; end if;
  if r.status <> 'pending' then return 'order is ' || r.status; end if;
  if p_currency <> 'XTR' or p_stars <> r.stars then return 'amount mismatch'; end if;
  if r.tg_user_id is distinct from p_tg then return 'wrong account'; end if;
  if not public._fair_open(r.user_id) then return 'Yarmarka yopilgan / The fair is closed'; end if;
  if public._fair_owned(r.user_id, r.kind, r.item_id) then return 'Bu sizda bor / You already own it'; end if;
  return null;
end $$;

create or replace function public.fair_payment_complete(p_order uuid, p_charge text, p_provider_charge text, p_stars int, p_tg bigint, p_raw jsonb)
returns json language plpgsql security definer set search_path = public as $$
declare r public.fair_orders; o public.fair_offers; had boolean;
begin
  if p_charge is null or length(p_charge) < 4 then raise exception 'charge id required'; end if;
  if exists (select 1 from public.fair_orders where telegram_payment_charge_id = p_charge) then return json_build_object('ok', true, 'duplicate', true); end if;
  select * into r from public.fair_orders where id = p_order and pay = 'stars' for update;
  if not found then return json_build_object('ok', false, 'error', 'order not found'); end if;
  if r.status in ('paid', 'refunded') then return json_build_object('ok', true, 'duplicate', true); end if;
  if p_stars <> r.stars or r.tg_user_id is distinct from p_tg then
    update public.fair_orders set status_reason = 'needs review: paid amount/account mismatch', raw = p_raw,
           telegram_payment_charge_id = p_charge, provider_payment_charge_id = p_provider_charge where id = r.id;
    return json_build_object('ok', false, 'error', 'mismatch');
  end if;
  -- paid: the item is handed over even if the fair closed in these seconds
  had := public._fair_owned(r.user_id, r.kind, r.item_id);
  update public.fair_orders set status = 'paid', status_reason = case when had then 'already owned: refund by hand' end, paid_at = now(),
         telegram_payment_charge_id = p_charge, provider_payment_charge_id = p_provider_charge, raw = p_raw where id = r.id;
  if had then return json_build_object('ok', false, 'error', 'already owned'); end if;
  perform public._fair_grant(r.user_id, r.kind, r.item_id);
  select * into o from public.fair_offers where kind = r.kind and id = r.item_id;
  return json_build_object('ok', true, 'name_uz', o.name_uz, 'name_en', o.name_en);
end $$;

-- fair items can never be bought through the ordinary shop (wrong window, no board)
do $$
begin
  if to_regprocedure('public._shop_buy_regular(text, text)') is null then
    alter function public.shop_buy(text, text) rename to _shop_buy_regular;
  end if;
end $$;
create or replace function public.shop_buy(p_slug text, p_key text) returns json
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.shop_items where slug = p_slug and collection = 'fair') then raise exception 'item not for sale'; end if;
  return public._shop_buy_regular(p_slug, p_key);
end $$;

revoke all on function public._fair_open(uuid), public._fair_owned(uuid, text, text), public._fair_grant(uuid, text, text),
  public._shop_buy_regular(text, text) from public, anon, authenticated;
revoke all on function public.fair_mine(), public.fair_buy(text, text), public.shop_buy(text, text) from public, anon;
grant execute on function public.fair_mine(), public.fair_buy(text, text), public.shop_buy(text, text) to authenticated;
do $$
declare f text;
begin
  foreach f in array array['fair_order_create(uuid, text, text)', 'fair_payment_precheck(uuid, int, text, bigint)',
                           'fair_payment_complete(uuid, text, text, int, bigint, jsonb)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;

-- admin dashboard: fair sales count too
create or replace function public.admin_dashboard()
 returns json
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare uid uuid := public._admin_require('dashboard'); today timestamptz := date_trunc('day', now() at time zone 'Asia/Tashkent') at time zone 'Asia/Tashkent';
begin
  return json_build_object(
    'users_total', (select count(*) from public.profiles),
    'users_online', (select count(*) from public.profiles where last_seen > now() - interval '2 minutes'),
    'users_today', (select count(*) from public.profiles where created_at >= today),
    'games_active', (select count(*) from public.matches where status = 'active'),
    'games_today', (select count(*) from public.matches where created_at >= today and status in ('active', 'finished')),
    'live_games', (select count(*) from public.matches where status = 'active' and is_public and started_at > now() - interval '6 hours'),
    'live_viewers', (select count(distinct user_id) from public.live_viewers where last_seen > now() - interval '45 seconds'),
    'payments_paid', (select count(*) from public.payment_orders where status = 'paid')
                   + (select count(*) from public.pass_orders where status = 'paid')
                   + (select count(*) from public.ticket_orders where status = 'paid')
                   + (select count(*) from public.fair_orders where status = 'paid' and pay = 'stars'),
    'stars_today', (select coalesce(sum(stars), 0) from public.payment_orders where status = 'paid' and paid_at >= today)
                 + (select coalesce(sum(stars), 0) from public.pass_orders where status = 'paid' and paid_at >= today)
                 + (select coalesce(sum(stars), 0) from public.ticket_orders where status = 'paid' and paid_at >= today)
                 + (select coalesce(sum(stars), 0) from public.fair_orders where status = 'paid' and paid_at >= today),
    'stars_total', (select coalesce(sum(stars), 0) from public.payment_orders where status = 'paid')
                 + (select coalesce(sum(stars), 0) from public.pass_orders where status = 'paid')
                 + (select coalesce(sum(stars), 0) from public.ticket_orders where status = 'paid')
                 + (select coalesce(sum(stars), 0) from public.fair_orders where status = 'paid'),
    'pass_paid', (select count(*) from public.pass_orders where status = 'paid'),
    'pass_stars_total', (select coalesce(sum(stars), 0) from public.pass_orders where status = 'paid'),
    'coins_circulation', (select coalesce(sum(balance), 0) from public.user_wallets),
    'purchases_today', (select count(*) from public.shop_purchases where created_at >= today and price_paid > 0)
                     + (select count(*) from public.payment_orders where status = 'paid' and paid_at >= today)
                     + (select count(*) from public.pass_orders where status = 'paid' and paid_at >= today)
                     + (select count(*) from public.ticket_orders where status = 'paid' and paid_at >= today)
                     + (select count(*) from public.fair_orders where status = 'paid' and paid_at >= today)
                     + (select count(*) from public.admin_audit_logs where action = 'tickets.grant' and created_at >= today
                          and coalesce((details->>'tickets')::int, 0) > 0),
    -- Event tickets today: Stars packs (paid through the bot) and so'm packs added by an admin
    'tickets_stars_today', (select coalesce(sum(stars), 0) from public.ticket_orders where status = 'paid' and paid_at >= today),
    'tickets_sold_today', (select count(*) from public.ticket_orders where status = 'paid' and paid_at >= today),
    'tickets_som_today', (select count(*) from public.admin_audit_logs where action = 'tickets.grant' and created_at >= today
                            and coalesce((details->>'tickets')::int, 0) > 0),
    'reports_open', (select count(*) from public.reports where status in ('open', 'in_review')),
    'banned', (select count(*) from public.profiles where banned_until > now()),
    'server_now', now());
end $function$;

notify pgrst, 'reload schema';

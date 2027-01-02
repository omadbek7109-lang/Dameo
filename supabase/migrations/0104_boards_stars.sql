-- DAMEO 0104 (Jan 2, 2027): the four new limited boards (0102) are sold for Telegram Stars too. Run after 0102 and 0103.
--  * The same order system as the fair and the avatars: payments (action 'fair') → invoice 'fr:<order>' → telegram-bot.
--    The copy gets its serial number when Telegram confirms the payment, from the same counter as the coin sales.
--  * Two people can never pay for the same last copy: when Telegram asks "may he pay?" (precheck) the copy is put aside for
--    that order for 10 minutes; copies put aside are not sold for coins either. Should a payment still come too late, nothing
--    is handed over and the order is marked for a refund by hand.
-- Additive, no player's data changes. Safe to run twice; prices changed later stay as they are.
alter table public.fair_orders add column if not exists reserved_at timestamptz;
insert into public.fair_offers (kind, id, name_uz, name_en, stars, coins)
  select 'board', i.slug, i.name_uz, i.name_en, 40, i.price from public.shop_items i join public.board_inventory s on s.slug = i.slug
   where i.slug in ('qoplon-board', 'ormon-board', 'ametist-board', 'sakura-gold-board')
on conflict (kind, id) do nothing;
-- the first version of this file said 35
update public.fair_offers set stars = 40 where kind = 'board' and stars = 35 and id in ('qoplon-board', 'ormon-board', 'ametist-board', 'sakura-gold-board');

create or replace function public._is_limited(p_kind text, p_id text) returns boolean
language sql stable security definer set search_path = public as $$
  select p_kind = 'board' and exists (select 1 from public.board_catalog c join public.shop_items i on i.slug = c.slug where c.slug = p_id and i.active and not i.retired)
$$;
-- copies put aside for Stars payments that are on their way (not counting p_except)
create or replace function public._board_reserved(p_slug text, p_except uuid default null) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.fair_orders o where o.kind = 'board' and o.item_id = p_slug and o.pay = 'stars' and o.status = 'pending'
     and o.reserved_at > now() - interval '10 minutes' and o.id is distinct from p_except
$$;

create or replace function public.board_buy(p_slug text, p_key text) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); i public.shop_items; st public.board_inventory; price int; bal bigint; n int; prev public.board_purchase_history;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_key is null or length(p_key) < 8 or length(p_key) > 80 then raise exception 'bad request key'; end if;
  if public._is_banned(uid) then raise exception 'account restricted'; end if;
  insert into public.user_wallets (user_id) values (uid) on conflict do nothing;
  perform 1 from public.user_wallets where user_id = uid for update;          -- 1) this player: one purchase at a time
  select * into prev from public.board_purchase_history where user_id = uid and idem_key = p_key;
  if found then                                                                 -- retry of the same request
    return json_build_object('ok', true, 'duplicate', true, 'item', prev.board_slug, 'serial', prev.serial, 'supply', prev.supply,
                             'balance', (select balance from public.user_wallets where user_id = uid));
  end if;
  select * into i from public.shop_items where slug = p_slug;
  if not found or not i.active or not exists (select 1 from public.board_catalog where slug = p_slug) then raise exception 'item not found'; end if;
  if i.retired then raise exception 'item not for sale'; end if;
  if exists (select 1 from public.user_board_collections where user_id = uid and board_slug = p_slug) then raise exception 'already owned'; end if;
  select * into st from public.board_inventory where slug = p_slug for update;  -- 2) this board: copies issued one by one
  if st.supply is not null and st.sold + public._board_reserved(p_slug) >= st.supply then raise exception 'sold out' using errcode = 'P0001'; end if;
  n := st.sold + 1;
  price := public._final_price(i);
  bal := (select balance from public.user_wallets where user_id = uid);
  if price > 0 then
    bal := public._wallet_apply(uid, -price, 'purchase', 'board', p_slug || '#' || n, 'buy:' || p_key, i.name_en || ' #' || n, null);
  end if;
  update public.board_inventory set sold = n where slug = p_slug;
  insert into public.user_board_collections (user_id, board_slug, serial, price_paid) values (uid, p_slug, n, price);
  insert into public.user_inventory (user_id, item_slug, source) values (uid, p_slug, 'purchase') on conflict do nothing;
  insert into public.shop_purchases (user_id, item_slug, price_paid, idem_key) values (uid, p_slug, price, p_key) on conflict do nothing;
  insert into public.board_purchase_history (user_id, board_slug, serial, supply, price_paid, balance_after, idem_key)
  values (uid, p_slug, n, st.supply, price, bal, p_key);
  return json_build_object('ok', true, 'item', p_slug, 'serial', n, 'supply', st.supply, 'price', price, 'balance', bal);
end $$;
create or replace function public.limited_stock(p_slot text) returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object(
           'slug', c.slug, 'tier', c.tier, 'icon', c.icon, 'supply', s.supply, 'sold', s.sold,
           'name_uz', i.name_uz, 'name_en', i.name_en, 'rarity', i.rarity, 'image_url', i.image_url,
           'stars', (select o.stars from public.fair_offers o where o.kind = i.slot and o.id = c.slug),
           'remaining', case when s.supply is null then null else greatest(s.supply - s.sold, 0) end,
           'sold_out', s.supply is not null and s.sold >= s.supply,
           'mine', (select json_build_object('serial', u.serial, 'acquired_at', u.acquired_at) from public.user_board_collections u
                     where u.user_id = auth.uid() and u.board_slug = c.slug))
         order by c.sort), '[]'::json)
  from public.board_catalog c join public.board_inventory s on s.slug = c.slug
  join public.shop_items i on i.slug = c.slug where i.active and i.slot = p_slot;
$$;
create or replace function public.fair_order_create(p_user uuid, p_kind text, p_id text) returns json
language plpgsql security definer set search_path = public as $$
declare o public.fair_offers; r public.fair_orders; tgid bigint; lim boolean := public._is_limited(p_kind, p_id); st public.board_inventory;
begin
  if public._is_banned(p_user) then raise exception 'account restricted'; end if;
  select * into o from public.fair_offers where kind = p_kind and id = p_id;
  if not found then raise exception 'item not found'; end if;
  if not lim and not public._fair_sells(p_user, p_kind) then raise exception 'fair closed'; end if;
  if public._fair_owned(p_user, p_kind, p_id) then raise exception 'already owned'; end if;
  if lim then
    select * into st from public.board_inventory where slug = p_id;
    if st.supply is not null and st.sold + public._board_reserved(p_id) >= st.supply then raise exception 'sold out'; end if;
  end if;
  select tg_id into tgid from public.profiles where id = p_user;
  if (select count(*) from public.fair_orders where user_id = p_user and pay = 'stars' and created_at > now() - interval '10 minutes') >= 15 then
    raise exception 'too many orders';
  end if;
  insert into public.fair_orders (user_id, kind, item_id, pay, stars, tg_user_id) values (p_user, p_kind, p_id, 'stars', o.stars, tgid) returning * into r;
  return json_build_object('order_id', r.id, 'stars', r.stars, 'name_uz', o.name_uz, 'name_en', o.name_en, 'kind', o.kind, 'limited', lim, 'supply', st.supply,
                           'board_uz', (select name_uz from public.shop_items where slug = o.with_board),
                           'board_en', (select name_en from public.shop_items where slug = o.with_board));
end $$;
create or replace function public.fair_payment_precheck(p_order uuid, p_stars int, p_currency text, p_tg bigint) returns text
language plpgsql security definer set search_path = public as $$
declare r public.fair_orders; lim boolean; st public.board_inventory;
begin
  select * into r from public.fair_orders where id = p_order and pay = 'stars';
  if not found then return 'order not found'; end if;
  if r.status <> 'pending' then return 'order is ' || r.status; end if;
  if p_currency <> 'XTR' or p_stars <> r.stars then return 'amount mismatch'; end if;
  if r.tg_user_id is distinct from p_tg then return 'wrong account'; end if;
  lim := public._is_limited(r.kind, r.item_id);
  if not lim and not public._fair_sells(r.user_id, r.kind) then return 'Yarmarka yopilgan / The fair is closed'; end if;
  if public._fair_owned(r.user_id, r.kind, r.item_id) then return 'Bu sizda bor / You already own it'; end if;
  if lim then
    select * into st from public.board_inventory where slug = r.item_id for update;   -- one order at a time
    if st.supply is not null and st.sold + public._board_reserved(r.item_id, r.id) >= st.supply then return 'Oxirgi nusxa sotilib bo''ldi / Sold out'; end if;
    update public.fair_orders set reserved_at = now() where id = r.id;
  end if;
  return null;
end $$;
create or replace function public.fair_payment_complete(p_order uuid, p_charge text, p_provider_charge text, p_stars int, p_tg bigint, p_raw jsonb)
returns json language plpgsql security definer set search_path = public as $$
declare r public.fair_orders; o public.fair_offers; had boolean; lim boolean; st public.board_inventory; n int;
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
  lim := public._is_limited(r.kind, r.item_id);
  if lim then
    insert into public.user_wallets (user_id) values (r.user_id) on conflict do nothing;
    perform 1 from public.user_wallets where user_id = r.user_id for update;   -- the same order of locks as in board_buy
    select * into st from public.board_inventory where slug = r.item_id for update;
  end if;
  had := public._fair_owned(r.user_id, r.kind, r.item_id);
  if lim and not had and st.supply is not null and st.sold + public._board_reserved(r.item_id, r.id) >= st.supply then
    update public.fair_orders set status = 'paid', status_reason = 'sold out: refund by hand', paid_at = now(), telegram_payment_charge_id = p_charge,
           provider_payment_charge_id = p_provider_charge, raw = p_raw where id = r.id;
    return json_build_object('ok', false, 'error', 'sold out');
  end if;
  update public.fair_orders set status = 'paid', status_reason = case when had then 'already owned: refund by hand' end, paid_at = now(),
         telegram_payment_charge_id = p_charge, provider_payment_charge_id = p_provider_charge, raw = p_raw where id = r.id;
  if had then return json_build_object('ok', false, 'error', 'already owned'); end if;
  if lim then
    n := st.sold + 1;
    update public.board_inventory set sold = n where slug = r.item_id;
    insert into public.user_board_collections (user_id, board_slug, serial, price_paid) values (r.user_id, r.item_id, n, 0);
    insert into public.user_inventory (user_id, item_slug, source) values (r.user_id, r.item_id, 'purchase') on conflict do nothing;
    insert into public.board_purchase_history (user_id, board_slug, serial, supply, price_paid, balance_after, idem_key)
    values (r.user_id, r.item_id, n, st.supply, 0, null, 'stars:' || r.id);
  else
    perform public._fair_grant(r.user_id, r.kind, r.item_id);
  end if;
  select * into o from public.fair_offers where kind = r.kind and id = r.item_id;
  return json_build_object('ok', true, 'name_uz', o.name_uz, 'name_en', o.name_en, 'kind', r.kind, 'limited', lim, 'serial', n, 'supply', st.supply);
end $$;

revoke all on function public._is_limited(text, text), public._board_reserved(text, uuid) from public, anon, authenticated;
notify pgrst, 'reload schema';

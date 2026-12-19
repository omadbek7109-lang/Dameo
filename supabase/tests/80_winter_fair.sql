-- run after all migrations: Winter Fair — window, coins, Stars, boards with sets, no double sale, closed shop_buy
\set ON_ERROR_STOP 1
begin;
do $$
declare u uuid := gen_random_uuid(); adm uuid := gen_random_uuid(); o json; r json; t text; oid uuid; bal bigint; n int;
  procedure_error text;
begin
  insert into auth.users (id, email, raw_user_meta_data) values (u, 'fair@test', '{"username":"fair_tester"}'), (adm, 'fa@test', '{"username":"fair_admin"}');
  update public.profiles set tg_id = 111222333 where id = u; update public.profiles set tg_id = 7550418397 where id = adm;
  perform public._wallet_apply(u, 30000, 'admin_credit', 'test', null, 'seed', null, null);
  perform set_config('request.jwt.claim.sub', u::text, true);
  if (select count(*) from public.fair_offers) <> 18 then raise exception 'offers'; end if;

  -- before the opening: closed for players, open for the owner
  update public.fair_settings set starts_at = now() + interval '1 hour', ends_at = now() + interval '3 days';
  begin perform public.fair_buy('board', 'wf-lion-board'); raise exception 'sold before opening'; exception when others then if sqlerrm !~ 'closed' then raise; end if; end;
  begin perform public.fair_order_create(u, 'board', 'wf-lion-board'); raise exception 'sold before opening'; exception when others then if sqlerrm !~ 'closed' then raise; end if; end;
  if not public._fair_open(adm) then raise exception 'owner cannot try'; end if;

  -- open: coins
  update public.fair_settings set starts_at = now() - interval '1 hour';
  r := public.fair_buy('piece', 'wf-eye-stones');
  if (r->>'balance')::bigint <> 17000 then raise exception 'balance %', r; end if;
  if not public._fair_owned(u, 'board', 'wf-gold-board') then raise exception 'no board with the set'; end if;
  begin perform public.fair_buy('piece', 'wf-eye-stones'); raise exception 'sold twice'; exception when others then if sqlerrm !~ 'owned' then raise; end if; end;
  begin perform public.fair_buy('board', 'wf-gold-board'); raise exception 'sold twice'; exception when others then if sqlerrm !~ 'owned' then raise; end if; end;
  perform public.fair_buy('frame', 'f-wf-lion');
  if (public.pass_equip('frame', 'f-wf-lion')->>'ok') <> 'true' then raise exception 'frame not worn'; end if;
  if not exists (select 1 from public.frames_active() f where f.user_id = u and f.frame = 'f-wf-lion') then raise exception 'frame not visible'; end if;
  perform public.equip_item('piece', 'wf-eye-stones'); perform public.equip_item('board', 'wf-gold-board');
  if public.cosmetics_of(u)::text !~ 'wf-eye-stones' then raise exception 'set not visible to the opponent'; end if;
  perform public.fair_buy('board', 'wf-whale-board');                                  -- 11 000 -> 5 000
  begin perform public.fair_buy('board', 'wf-wood-board'); raise exception 'sold on credit'; exception when others then if sqlerrm !~ 'insufficient' then raise; end if; end;
  if public._fair_owned(u, 'board', 'wf-wood-board') then raise exception 'given without paying'; end if;
  select balance into bal from public.user_wallets where user_id = u; if bal <> 5000 then raise exception 'balance %', bal; end if;

  -- Stars
  o := public.fair_order_create(u, 'piece', 'wf-snow-stones'); oid := (o->>'order_id')::uuid;
  if (o->>'stars')::int <> 40 or o->>'board_uz' <> 'Qishki Kulba' then raise exception 'order %', o; end if;
  if public._fair_owned(u, 'piece', 'wf-snow-stones') then raise exception 'given before payment'; end if;
  if public.fair_payment_precheck(oid, 40, 'XTR', 111222333) is not null then raise exception 'precheck'; end if;
  if public.fair_payment_precheck(oid, 1, 'XTR', 111222333) is null then raise exception 'wrong amount passed'; end if;
  if public.fair_payment_precheck(oid, 40, 'XTR', 5) is null then raise exception 'wrong account passed'; end if;
  r := public.fair_payment_complete(oid, 'charge-1', null, 40, 111222333, '{}'); if not (r->>'ok')::boolean then raise exception '%', r; end if;
  r := public.fair_payment_complete(oid, 'charge-1', null, 40, 111222333, '{}'); if not (r->>'duplicate')::boolean then raise exception '%', r; end if;
  if not (public._fair_owned(u, 'piece', 'wf-snow-stones') and public._fair_owned(u, 'board', 'wf-wood-board')) then raise exception 'not handed over'; end if;
  -- two open invoices for one item: the second can't be paid
  o := public.fair_order_create(u, 'frame', 'f-wf-santa'); r := public.fair_order_create(u, 'frame', 'f-wf-santa');
  perform public.fair_payment_complete((o->>'order_id')::uuid, 'charge-2', null, 20, 111222333, '{}');
  if public.fair_payment_precheck((r->>'order_id')::uuid, 20, 'XTR', 111222333) is null then raise exception 'second payment passed'; end if;

  -- closed: nothing is sold, an old invoice can't be paid, the items stay
  o := public.fair_order_create(u, 'frame', 'f-wf-dragon');
  update public.fair_settings set ends_at = now() - interval '1 second';
  if public.fair_payment_precheck((o->>'order_id')::uuid, 20, 'XTR', 111222333) is null then raise exception 'paid after closing'; end if;
  begin perform public.fair_buy('board', 'wf-stars-board'); raise exception 'sold after closing'; exception when others then if sqlerrm !~ 'closed' then raise; end if; end;
  if public._fair_open(adm) then raise exception 'owner buys after closing'; end if;
  select json_array_length(public.fair_mine()) into n; if n <> 7 then raise exception 'mine %: %', n, public.fair_mine(); end if;
  -- the ordinary shop never sells fair items and still sells its own
  begin perform public.shop_buy('wf-stars-board', 'key-12345678'); raise exception 'shop sold a fair item'; exception when others then if sqlerrm !~ 'not for sale' then raise; end if; end;
  select slug into t from public.shop_items where collection <> 'fair' and active and not retired and not is_free and not is_default and not premium_only and price between 1 and 5000
    and slot <> 'board' and not exists (select 1 from public.board_catalog c where c.slug = shop_items.slug) limit 1;
  if t is not null then perform public.shop_buy(t, 'key-87654321'); if not exists (select 1 from public.user_inventory where user_id = u and item_slug = t) then raise exception 'shop broken'; end if; raise notice 'ordinary shop ok: %', t; end if;
  -- dashboard
  perform set_config('request.jwt.claim.sub', adm::text, true);
  raise notice 'dashboard stars_today %, purchases %', public.admin_dashboard()->>'stars_today', public.admin_dashboard()->>'purchases_today';
  raise notice 'WINTER FAIR OK';
end $$;
-- players can't call the server-only functions or touch the tables
set local role authenticated;
do $$ begin
  begin perform public._fair_grant(gen_random_uuid(), 'frame', 'f-wf-lion'); raise exception 'open door: grant'; exception when insufficient_privilege then null; end;
  begin perform public.fair_payment_complete(gen_random_uuid(), 'xxxxx', null, 1, 1, '{}'); raise exception 'open door: complete'; exception when insufficient_privilege then null; end;
  begin perform public._shop_buy_regular('wf-lion-board', 'key-12345678'); raise exception 'open door: regular'; exception when insufficient_privilege then null; end;
  begin perform 1 from public.fair_orders; raise exception 'open door: orders'; exception when insufficient_privilege then null; end;
  raise notice 'PERMISSIONS OK';
end $$;
rollback;

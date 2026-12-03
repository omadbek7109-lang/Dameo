-- Profile backgrounds sold in the shop for DAMEO Coins (Dec 2026).
--  * A background is an ordinary shop item with slot 'background' in the new category 'backgrounds' (Fonlar). The admin
--    adds it in the admin panel (artwork uploaded to the public 'shop' bucket, name, price) — no code change per item.
--  * Buying: the usual shop_buy (coins, idempotent). Wearing: equip_item('background', slug) -> profiles.equipped_background.
--  * One background at a time: wearing a shop background takes off the Pass background and the other way round.
--  * Everyone sees it: _pass_worn() returns background = 'url:<artwork>' for a shop background (the app draws it).
--  * DAMEO Pass backgrounds stay Pass-only (they are not shop items).
-- Players can no longer upload their own avatar photo (app change); photos already uploaded stay.

alter table public.shop_items drop constraint if exists shop_items_slot_check;
alter table public.shop_items add constraint shop_items_slot_check check (slot = any (array['piece', 'board', 'effect', 'background']));

alter table public.profiles
  add column if not exists equipped_background text references public.shop_items (slug) on update cascade on delete set null;

-- hidden until the first backgrounds are added (admin panel -> Do'kon -> category -> "visible");
-- shop admins already see it (and its items) in the shop, so they can try buying and wearing before players do
insert into public.shop_categories (id, name_uz, name_en, sort, visible)
values ('backgrounds', 'Fonlar', 'Backgrounds', 3, false)
on conflict (id) do nothing;

create or replace function public.equip_item(p_slot text, p_slug text)
 returns json
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare uid uuid := auth.uid(); i public.shop_items;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_slot not in ('piece', 'board', 'effect', 'background') then raise exception 'bad slot'; end if;
  if p_slug is not null then
    select * into i from public.shop_items where slug = p_slug;
    if not found or i.slot <> p_slot then raise exception 'item not found'; end if;
    if not (i.is_free or i.is_default or exists (select 1 from public.user_inventory where user_id = uid and item_slug = i.slug)) then
      raise exception 'not owned';
    end if;
  end if;
  if p_slot = 'piece' then update public.profiles set equipped_piece = p_slug where id = uid;
  elsif p_slot = 'board' then update public.profiles set equipped_board = p_slug where id = uid;
  elsif p_slot = 'background' then
    update public.profiles set equipped_background = p_slug where id = uid;
    if p_slug is not null then delete from public.pass_equipped where user_id = uid and kind = 'background'; end if;
  else update public.profiles set equipped_effect = p_slug where id = uid; end if;
  return json_build_object('ok', true, 'slot', p_slot, 'slug', p_slug);
end $function$;

create or replace function public.pass_equip(p_kind text, p_id text)
 returns json
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_kind not in ('emoji', 'frame', 'background', 'badge', 'title', 'victory') then return json_build_object('ok', false); end if;
  if p_id is null then
    delete from public.pass_equipped where user_id = uid and kind = p_kind;
    return json_build_object('ok', true);
  end if;
  if not exists (select 1 from public.pass_cosmetics c where c.user_id = uid and c.kind = p_kind and c.id = p_id
                   and (c.until is null or c.until > now())) then
    return json_build_object('ok', false);
  end if;
  if p_kind = 'frame' then
    update public.profiles set equipped_frame = null, equipped_frame_item = null
     where id = uid and (equipped_frame is not null or equipped_frame_item is not null);
  end if;
  if p_kind = 'background' then
    update public.profiles set equipped_background = null where id = uid and equipped_background is not null;
  end if;
  insert into public.pass_equipped (user_id, kind, id) values (uid, p_kind, p_id)
  on conflict (user_id, kind) do update set id = excluded.id;
  return json_build_object('ok', true);
end $function$;

create or replace function public._pass_worn(p_uid uuid)
 returns json
 language sql
 stable security definer
 set search_path to 'public'
as $function$
select coalesce(json_object_agg(t.k, t.v), '{}'::json) from (
select q.kind as k, q.id as v
from public.pass_equipped q
join public.pass_cosmetics c on c.user_id = q.user_id and c.kind = q.kind and c.id = q.id
where q.user_id = p_uid and (c.until is null or c.until > now())
union all
select 'combo', string_agg(c.id, ',' order by c.id)
from public.pass_cosmetics c
where c.user_id = p_uid and c.kind = 'combo' and (c.until is null or c.until > now())
having count(*) > 0
union all
-- a shop background (only when no Pass background is worn)
select 'background', 'url:' || i.image_url
from public.profiles p join public.shop_items i on i.slug = p.equipped_background
where p.id = p_uid and i.image_url is not null
  and not exists (select 1 from public.pass_equipped q
                    join public.pass_cosmetics c on c.user_id = q.user_id and c.kind = q.kind and c.id = q.id
                   where q.user_id = p_uid and q.kind = 'background' and (c.until is null or c.until > now()))
) t
$function$;

create or replace function public.shop_catalog()
 returns json
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select json_build_object(
    'categories', (select coalesce(json_agg(json_build_object('id', c.id, 'name_uz', c.name_uz, 'name_en', c.name_en) order by c.sort), '[]'::json)
                     from public.shop_categories c where c.visible or (c.id = 'backgrounds' and public.admin_has_perm(auth.uid(), 'shop.manage'))),
    'items', (select coalesce(json_agg(json_build_object(
                'slug', i.slug, 'category_id', i.category_id, 'slot', i.slot, 'collection', i.collection,
                'name_uz', i.name_uz, 'name_en', i.name_en, 'desc_uz', i.desc_uz, 'desc_en', i.desc_en, 'rarity', i.rarity,
                'price', i.price, 'final_price', public._final_price(i), 'discount_percent', i.discount_percent,
                'is_free', i.is_free, 'is_default', i.is_default, 'retired', i.retired, 'premium_only', i.premium_only,
                'style', i.style, 'image_url', i.image_url,
                'owned', i.is_free or i.is_default or exists (select 1 from public.user_inventory v where v.user_id = auth.uid() and v.item_slug = i.slug))
              order by i.sort, i.slug), '[]'::json)
              from public.shop_items i join public.shop_categories c on c.id = i.category_id
              where i.active and (c.visible or (c.id = 'backgrounds' and public.admin_has_perm(auth.uid(), 'shop.manage')))),
    'equipped', (select json_build_object('piece', p.equipped_piece, 'board', p.equipped_board, 'effect', p.equipped_effect,
                                          'background', p.equipped_background)
                   from public.profiles p where p.id = auth.uid()));
$function$;

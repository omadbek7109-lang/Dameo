-- DAMEO 0103 (Jan 2, 2027): 🖼 ready-made profile pictures (owner's art, public/ava) for Telegram Stars or DAMEO Coins.
--  * Sold through the order system of the Winter Fair (0080): kind 'avatar' in fair_offers; coins: fair_buy, Stars: payments
--    (action 'fair') → fair_order_create → invoice 'fr:<order>' → telegram-bot → fair_payment_complete. Always on sale: the
--    fair's dates are for its own items only.
--  * player_avatars: who owns which picture (the couple set gives both). A worn one is profiles.avatar = 'ava:<id>'.
--  * Nobody can wear a picture he does not own, whatever the app sends (trigger profiles_avatar_guard).
--  * The look a player had before his first bought picture is kept (player_own_look), so he can put it back.
-- Additive: nobody's picture, balance or items change. Safe to run twice; prices changed later stay as they are.
alter table public.fair_offers add column if not exists pics text[];
alter table public.fair_offers drop constraint if exists fair_offers_kind_check;
alter table public.fair_offers add constraint fair_offers_kind_check check (kind in ('piece', 'board', 'frame', 'avatar') and (kind <> 'avatar' or pics is not null));
insert into public.fair_offers (kind, id, name_uz, name_en, stars, coins, pics) values
  ('avatar', 'boss',  'Qizil damka',      'Red King',        20, 6000, '{boss}'),
  ('avatar', 'shade', 'Ko''k nigoh',      'Blue Gaze',       20, 6000, '{shade}'),
  ('avatar', 'snow',  'Qor malikasi',     'Snow Queen',      20, 6000, '{snow}'),
  ('avatar', 'fire',  'Olov shahzodasi',  'Prince of Fire',  20, 6000, '{fire}'),
  ('avatar', 'ice',   'Muz malikasi',     'Princess of Ice', 20, 6000, '{ice}'),
  ('avatar', 'pair-ice-fire', 'Muz va Olov', 'Ice and Fire', 35, 10000, '{fire,ice}')
on conflict (kind, id) do nothing;

create table if not exists public.player_avatars (
  user_id     uuid not null references public.profiles(id) on delete cascade,
  id          text not null check (id ~ '^[a-z0-9-]{2,24}$'),
  acquired_at timestamptz not null default now(),
  primary key (user_id, id)
);
create table if not exists public.player_own_look (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  seed    text not null
);
alter table public.player_avatars enable row level security;
alter table public.player_own_look enable row level security;
revoke all on public.player_avatars, public.player_own_look from public, anon, authenticated;

-- 'ava:<id>' is a good value too; the rest of the rule stays as it is on this server
do $$
declare d text;
begin
  select pg_get_constraintdef(oid) into d from pg_constraint where conrelid = 'public.profiles'::regclass and conname = 'avatar_format';
  if d is not null and d not like '%ava:%' then
    alter table public.profiles drop constraint avatar_format;
    execute format('alter table public.profiles add constraint avatar_format check (%s or avatar ~ %L)', regexp_replace(regexp_replace(d, '^CHECK ', ''), ' NOT VALID$', ''), '^ava:[a-z0-9-]{2,24}$');
  end if;
end $$;

create or replace function public._avatar_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare was text := case when tg_op = 'UPDATE' then old.avatar end;
begin
  if new.avatar is distinct from was and new.avatar like 'ava:%' then
    if not exists (select 1 from public.player_avatars a where a.user_id = new.id and a.id = substr(new.avatar, 5)) then
      raise exception 'avatar not owned' using errcode = '42501';
    end if;
    if was is not null and was not like 'ava:%' then
      insert into public.player_own_look (user_id, seed) values (new.id, was) on conflict (user_id) do update set seed = excluded.seed;
    end if;
  end if;
  return new;
end $$;
revoke all on function public._avatar_guard() from public, anon, authenticated;
create or replace trigger profiles_avatar_guard before insert or update of avatar on public.profiles for each row execute function public._avatar_guard();

-- the pictures with their prices, which ones are mine, and my own look (a colour or a photo)
create or replace function public.avatar_state() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'offers', (select coalesce(json_agg(json_build_object('id', o.id, 'stars', o.stars, 'coins', o.coins)), '[]'::json) from public.fair_offers o where o.kind = 'avatar'),
    'owned', (select coalesce(json_agg(a.id order by a.acquired_at, a.id), '[]'::json) from public.player_avatars a where a.user_id = auth.uid()),
    'own', (select case when p.avatar like 'ava:%' then l.seed else p.avatar end from public.profiles p left join public.player_own_look l on l.user_id = p.id where p.id = auth.uid()))
$$;
revoke all on function public.avatar_state() from public, anon;
grant execute on function public.avatar_state() to authenticated;

/* ------------------------------------------------------------------ the functions of 0080 with one more kind */
create or replace function public._fair_sells(p_user uuid, p_kind text) returns boolean
language sql stable security definer set search_path = public as $$ select p_kind = 'avatar' or public._fair_open(p_user) $$;

create or replace function public._fair_owned(p_user uuid, p_kind text, p_id text) returns boolean
language sql stable security definer set search_path = public as $$
  select case when p_kind = 'frame' then exists (select 1 from public.pass_cosmetics c where c.user_id = p_user and c.kind = 'frame' and c.id = p_id and c.until is null)
              when p_kind = 'avatar' then p_user is not null and not exists (select 1 from public.fair_offers o, unnest(o.pics) x
                     where o.kind = 'avatar' and o.id = p_id and not exists (select 1 from public.player_avatars a where a.user_id = p_user and a.id = x))
              else exists (select 1 from public.user_inventory v where v.user_id = p_user and v.item_slug = p_id) end;
$$;
create or replace function public._fair_grant(p_user uuid, p_kind text, p_id text) returns void
language plpgsql security definer set search_path = public as $$
declare b text;
begin
  if p_kind = 'avatar' then
    insert into public.player_avatars (user_id, id) select p_user, x from public.fair_offers o, unnest(o.pics) x where o.kind = 'avatar' and o.id = p_id
    on conflict do nothing;
    return;
  end if;
  if p_kind = 'frame' then
    insert into public.pass_cosmetics (user_id, kind, id, season, until) values (p_user, 'frame', p_id, 0, null)
    on conflict (user_id, kind, id) do update set until = null;
    return;
  end if;
  insert into public.user_inventory (user_id, item_slug, source) values (p_user, p_id, 'purchase') on conflict do nothing;
  select with_board into b from public.fair_offers where kind = p_kind and id = p_id;
  if b is not null then insert into public.user_inventory (user_id, item_slug, source) values (p_user, b, 'purchase') on conflict do nothing; end if;
end $$;
create or replace function public.fair_buy(p_kind text, p_id text) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); o public.fair_offers; ord uuid; bal bigint;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if public._is_banned(uid) then raise exception 'account restricted'; end if;
  select * into o from public.fair_offers where kind = p_kind and id = p_id;
  if not found then raise exception 'item not found'; end if;
  if not public._fair_sells(uid, p_kind) then raise exception 'fair closed'; end if;
  insert into public.user_wallets (user_id) values (uid) on conflict do nothing;
  perform 1 from public.user_wallets where user_id = uid for update;          -- one purchase at a time per player
  if public._fair_owned(uid, p_kind, p_id) then raise exception 'already owned'; end if;
  insert into public.fair_orders (user_id, kind, item_id, pay, coins, status, paid_at) values (uid, p_kind, p_id, 'coins', o.coins, 'paid', now()) returning id into ord;
  bal := public._wallet_apply(uid, -o.coins, 'purchase', 'fair', p_kind || ':' || p_id, 'fair:' || ord, o.name_en, null);
  perform public._fair_grant(uid, p_kind, p_id);
  return json_build_object('ok', true, 'balance', bal);
end $$;
create or replace function public.fair_order_create(p_user uuid, p_kind text, p_id text) returns json
language plpgsql security definer set search_path = public as $$
declare o public.fair_offers; r public.fair_orders; tgid bigint;
begin
  if public._is_banned(p_user) then raise exception 'account restricted'; end if;
  select * into o from public.fair_offers where kind = p_kind and id = p_id;
  if not found then raise exception 'item not found'; end if;
  if not public._fair_sells(p_user, p_kind) then raise exception 'fair closed'; end if;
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
  if not public._fair_sells(r.user_id, r.kind) then return 'Yarmarka yopilgan / The fair is closed'; end if;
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
  return json_build_object('ok', true, 'name_uz', o.name_uz, 'name_en', o.name_en, 'kind', r.kind);
end $$;

revoke all on function public._fair_sells(uuid, text), public._fair_owned(uuid, text, text), public._fair_grant(uuid, text, text) from public, anon, authenticated;
notify pgrst, 'reload schema';

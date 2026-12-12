-- DAMEO 0076 (Dec 12, 2026): "Reytingni 1200 ga qaytarish" — a player whose rating fell below 1200 can set it back
-- to 1200 for 25 Telegram Stars (Stars only), at most once every 30 days. Paid through the bot like the ticket packs:
--   payments (action 'rating_reset') → rating_reset_order_create → invoice 'rr:<order>' → telegram-bot
--   pre_checkout → rating_reset_precheck → successful_payment → rating_reset_complete (the only place the rating changes).
-- Only the rating changes (games, wins, coins, Pass… stay). It is written to rating_history with source 'reset' and does
-- not count for the daily rating (that one is built from games). Additive.

create table if not exists public.rating_reset_orders (
  id                         uuid primary key default gen_random_uuid(),
  user_id                    uuid not null references public.profiles(id) on delete cascade,
  stars                      int  not null check (stars > 0),
  status                     text not null default 'pending' check (status in ('pending', 'paid', 'rejected', 'refunded')),
  status_reason              text,
  tg_user_id                 bigint,
  old_rating                 int,
  telegram_payment_charge_id text unique,
  provider_payment_charge_id text,
  raw                        jsonb,
  created_at                 timestamptz not null default now(),
  paid_at                    timestamptz
);
create index if not exists rating_reset_orders_user_idx on public.rating_reset_orders (user_id, created_at desc);
alter table public.rating_reset_orders enable row level security;

create or replace function public._rating_reset_price() returns int language sql immutable as $$ select 25 $$;
create or replace function public._rating_reset_target() returns int language sql immutable as $$ select 1200 $$;

-- when this player may reset again (null = now)
create or replace function public._rating_reset_next(p_user uuid) returns timestamptz
language sql stable security definer set search_path = public as $$
  select case when max(paid_at) > now() - interval '30 days' then max(paid_at) + interval '30 days' end
    from public.rating_reset_orders where user_id = p_user and status = 'paid';
$$;

-- for the app: can I reset, and when
create or replace function public.rating_reset_info() returns json
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid(); r int; nx timestamptz;
begin
  if uid is null then return null; end if;
  select rating into r from public.profiles where id = uid;
  nx := public._rating_reset_next(uid);
  return json_build_object('rating', r, 'target', public._rating_reset_target(), 'price', public._rating_reset_price(),
                           'eligible', r < public._rating_reset_target() and nx is null, 'next_at', nx);
end $$;

create or replace function public.rating_reset_order_create(p_user uuid) returns json
language plpgsql security definer set search_path = public as $$
declare o public.rating_reset_orders; tgid bigint; r int;
begin
  if public._is_banned(p_user) then raise exception 'account restricted'; end if;
  select rating, tg_id into r, tgid from public.profiles where id = p_user;
  if r is null then raise exception 'user not found'; end if;
  if r >= public._rating_reset_target() then raise exception 'rating is not below 1200'; end if;
  if public._rating_reset_next(p_user) is not null then raise exception 'too soon'; end if;
  if (select count(*) from public.rating_reset_orders where user_id = p_user and created_at > now() - interval '10 minutes') >= 5 then
    raise exception 'too many orders';
  end if;
  insert into public.rating_reset_orders (user_id, stars, tg_user_id, old_rating)
  values (p_user, public._rating_reset_price(), tgid, r) returning * into o;
  return json_build_object('order_id', o.id, 'stars', o.stars, 'rating', r);
end $$;

create or replace function public.rating_reset_precheck(p_order uuid, p_stars int, p_currency text, p_tg bigint) returns text
language plpgsql security definer set search_path = public as $$
declare o public.rating_reset_orders; r int;
begin
  select * into o from public.rating_reset_orders where id = p_order;
  if not found then return 'order not found'; end if;
  if o.status <> 'pending' then return 'order is ' || o.status; end if;
  if o.created_at < now() - interval '1 day' then return 'order expired'; end if;
  if p_currency <> 'XTR' or p_stars <> o.stars then return 'amount mismatch'; end if;
  if o.tg_user_id is distinct from p_tg then return 'wrong account'; end if;
  select rating into r from public.profiles where id = o.user_id;
  if r >= public._rating_reset_target() then return 'Your rating is already 1200 or more'; end if;
  if public._rating_reset_next(o.user_id) is not null then return 'Only once every 30 days'; end if;
  return null;
end $$;

create or replace function public.rating_reset_complete(p_order uuid, p_charge text, p_provider_charge text, p_stars int, p_tg bigint, p_raw jsonb)
returns json language plpgsql security definer set search_path = public as $$
declare o public.rating_reset_orders; r int; tgt int := public._rating_reset_target();
begin
  if p_charge is null or length(p_charge) < 4 then raise exception 'charge id required'; end if;
  if exists (select 1 from public.rating_reset_orders where telegram_payment_charge_id = p_charge) then
    return json_build_object('ok', true, 'duplicate', true);
  end if;
  select * into o from public.rating_reset_orders where id = p_order for update;
  if not found then return json_build_object('ok', false, 'error', 'order not found'); end if;
  if o.status in ('paid', 'refunded') then return json_build_object('ok', true, 'duplicate', true); end if;
  if p_stars <> o.stars or o.tg_user_id is distinct from p_tg then
    update public.rating_reset_orders set status_reason = 'needs review: paid amount/account mismatch', raw = p_raw,
           telegram_payment_charge_id = p_charge, provider_payment_charge_id = p_provider_charge where id = o.id;
    return json_build_object('ok', false, 'error', 'mismatch');
  end if;
  select rating into r from public.profiles where id = o.user_id for update;
  update public.rating_reset_orders set status = 'paid', status_reason = null, paid_at = now(), old_rating = r,
         telegram_payment_charge_id = p_charge, provider_payment_charge_id = p_provider_charge, raw = p_raw where id = o.id;
  if r < tgt then
    update public.profiles set rating = tgt, last_delta = tgt - r where id = o.user_id;
    insert into public.rating_history (user_id, match_id, rating, source, delta) values (o.user_id, null, tgt, 'reset', tgt - r);
  end if;
  return json_build_object('ok', true, 'user_id', o.user_id, 'old_rating', r, 'rating', greatest(r, tgt));
end $$;

revoke all on function public._rating_reset_next(uuid) from public, anon, authenticated;
revoke all on function public.rating_reset_info() from public, anon;
grant execute on function public.rating_reset_info() to authenticated;
do $$
declare f text;
begin
  foreach f in array array['rating_reset_order_create(uuid)', 'rating_reset_precheck(uuid, int, text, bigint)',
                           'rating_reset_complete(uuid, text, text, int, bigint, jsonb)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;

-- 0052 — Admin: Premium Pass purchases (pass_orders, paid in Telegram Stars) count as payments too.
--  * Dashboard: "Paid transactions", "Revenue today" and "Total revenue" add the paid Premium Pass orders to the
--    coin purchases (before, only payment_orders were counted, so a 50 ⭐ pass did not show).
--  * Payments list: pass orders are listed with the coin orders (coins 0, status_reason "Premium Pass · Season N"),
--    so the admin sees every Stars payment in one place. Same columns as before (the app needs no change to read it).
-- Read-only for users: nothing about balances, passes or orders changes. Additive: CREATE OR REPLACE of two functions.

create or replace function public.admin_dashboard()
returns json language plpgsql security definer set search_path = public as $$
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
                   + (select count(*) from public.pass_orders where status = 'paid'),
    'stars_today', (select coalesce(sum(stars), 0) from public.payment_orders where status = 'paid' and paid_at >= today)
                 + (select coalesce(sum(stars), 0) from public.pass_orders where status = 'paid' and paid_at >= today),
    'stars_total', (select coalesce(sum(stars), 0) from public.payment_orders where status = 'paid')
                 + (select coalesce(sum(stars), 0) from public.pass_orders where status = 'paid'),
    'pass_paid', (select count(*) from public.pass_orders where status = 'paid'),
    'pass_stars_total', (select coalesce(sum(stars), 0) from public.pass_orders where status = 'paid'),
    'coins_circulation', (select coalesce(sum(balance), 0) from public.user_wallets),
    'purchases_today', (select count(*) from public.shop_purchases where created_at >= today),
    'reports_open', (select count(*) from public.reports where status in ('open', 'in_review')),
    'banned', (select count(*) from public.profiles where banned_until > now()),
    'server_now', now());
end $$;

create or replace function public.admin_payments(p_status text default null, p_limit integer default 30, p_offset integer default 0)
returns table(id uuid, user_id uuid, username text, coins integer, stars integer, status text, status_reason text,
              telegram_payment_charge_id text, created_at timestamptz, paid_at timestamptz, refunded_at timestamptz, total bigint)
language plpgsql security definer set search_path = public as $$
declare uid uuid := public._admin_require('payments.view');
begin
  return query
    with a as (
      select o.id, o.user_id, o.coins, o.stars, o.status, o.status_reason, o.telegram_payment_charge_id, o.created_at, o.paid_at, o.refunded_at
        from public.payment_orders o
      union all
      select q.id, q.user_id, 0, q.stars, q.status,
             'Premium Pass · Season ' || q.season || coalesce(' · ' || q.status_reason, ''),
             q.telegram_payment_charge_id, q.created_at, q.paid_at, null::timestamptz
        from public.pass_orders q
    )
    select a.id, a.user_id, p.username, a.coins, a.stars, a.status, a.status_reason, a.telegram_payment_charge_id,
           a.created_at, a.paid_at, a.refunded_at, count(*) over ()
      from a left join public.profiles p on p.id = a.user_id
     where p_status is null or a.status = p_status
     order by a.created_at desc limit greatest(1, least(p_limit, 100)) offset greatest(0, p_offset);
end $$;

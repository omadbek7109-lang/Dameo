-- Admin dashboard "Bugungi xaridlar" (purchases_today): count only real purchases made today —
--   * boards and shop items bought with coins for a price above 0 (shop_purchases, written by shop_buy / board_buy),
--   * Telegram Stars payments that actually went through (payment_orders + pass_orders with status 'paid').
-- Unpaid ("pending") Stars orders and free items are not purchases. Everything else is unchanged.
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
                   + (select count(*) from public.pass_orders where status = 'paid'),
    'stars_today', (select coalesce(sum(stars), 0) from public.payment_orders where status = 'paid' and paid_at >= today)
                 + (select coalesce(sum(stars), 0) from public.pass_orders where status = 'paid' and paid_at >= today),
    'stars_total', (select coalesce(sum(stars), 0) from public.payment_orders where status = 'paid')
                 + (select coalesce(sum(stars), 0) from public.pass_orders where status = 'paid'),
    'pass_paid', (select count(*) from public.pass_orders where status = 'paid'),
    'pass_stars_total', (select coalesce(sum(stars), 0) from public.pass_orders where status = 'paid'),
    'coins_circulation', (select coalesce(sum(balance), 0) from public.user_wallets),
    'purchases_today', (select count(*) from public.shop_purchases where created_at >= today and price_paid > 0)
                     + (select count(*) from public.payment_orders where status = 'paid' and paid_at >= today)
                     + (select count(*) from public.pass_orders where status = 'paid' and paid_at >= today),
    'reports_open', (select count(*) from public.reports where status in ('open', 'in_review')),
    'banned', (select count(*) from public.profiles where banned_until > now()),
    'server_now', now());
end $function$;

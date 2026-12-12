-- DAMEO 0075 (Dec 12, 2026): Event ticket sales in the admin dashboard.
-- "Bugungi tushum" / "Jami tushum" / "To'langan tranzaksiyalar" now include Event ticket packs paid with Stars
-- (ticket_orders 'paid'), and "Bugungi xaridlar" also counts so'm packs added by an admin ("Chipta qo'shish").
-- New fields for the Event tile: tickets_sold_today, tickets_stars_today, tickets_som_today. Same as 0054 otherwise.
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
                   + (select count(*) from public.ticket_orders where status = 'paid'),
    'stars_today', (select coalesce(sum(stars), 0) from public.payment_orders where status = 'paid' and paid_at >= today)
                 + (select coalesce(sum(stars), 0) from public.pass_orders where status = 'paid' and paid_at >= today)
                 + (select coalesce(sum(stars), 0) from public.ticket_orders where status = 'paid' and paid_at >= today),
    'stars_total', (select coalesce(sum(stars), 0) from public.payment_orders where status = 'paid')
                 + (select coalesce(sum(stars), 0) from public.pass_orders where status = 'paid')
                 + (select coalesce(sum(stars), 0) from public.ticket_orders where status = 'paid'),
    'pass_paid', (select count(*) from public.pass_orders where status = 'paid'),
    'pass_stars_total', (select coalesce(sum(stars), 0) from public.pass_orders where status = 'paid'),
    'coins_circulation', (select coalesce(sum(balance), 0) from public.user_wallets),
    'purchases_today', (select count(*) from public.shop_purchases where created_at >= today and price_paid > 0)
                     + (select count(*) from public.payment_orders where status = 'paid' and paid_at >= today)
                     + (select count(*) from public.pass_orders where status = 'paid' and paid_at >= today)
                     + (select count(*) from public.ticket_orders where status = 'paid' and paid_at >= today)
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

#!/usr/bin/env bash
# DAMEO: what the New Year box brought (read only, sends nothing).
#   curl -fsS <raw url>/scripts/vps/quti-stat.sh | bash
# "Came through a letter" = the account was made at most 1 hour before its first letter.
set -euo pipefail
DB="$(docker ps --format '{{.Names}}' | grep -E '(^|[-_])db([-_][0-9]+)?$' | head -1)"
[ -n "$DB" ] || { echo "✗ baza konteyneri topilmadi" >&2; exit 1; }
docker exec -i "$DB" psql -U postgres -d postgres -qAt -v ON_ERROR_STOP=1 <<'SQL'
create temp table f as select author as id, min(created_at) as at from public.ny_letters group by 1;
create temp table g as
  select u.id, count(*) as n from (
    select white_id as id from public.matches where status = 'finished' and coalesce(move_count, 0) >= 2
    union all select black_id from public.matches where status = 'finished' and coalesce(move_count, 0) >= 2 and black_id is not null) u group by 1;
create temp table p as
  select p.id, p.created_at, p.last_seen, coalesce(g.n, 0) as n,
         coalesce(f.at >= p.created_at and f.at <= p.created_at + interval '1 hour', false) as via,
         exists (select 1 from public.ny_boxes b where b.owner = p.id) as box
    from public.profiles p left join f on f.id = p.id left join g on g.id = p.id
   where p.created_at >= (select min(created_at) from public.ny_boxes);
create function pg_temp.pc(a bigint, b bigint) returns text language sql as $$ select a || ' (' || coalesce(round(100.0 * a / nullif(b, 0)), 0) || '%)' $$;
select e'\n🎁 MAKTUB QUTISI — YAKUN';
select '  Qutilar:             ' || (select count(*) from public.ny_boxes)
  || e'\n  Xat kelgan qutilar:  ' || pg_temp.pc((select count(distinct owner) from public.ny_letters), (select count(*) from public.ny_boxes))
  || e'\n  Jami xatlar:         ' || (select count(*) from public.ny_letters) || '  (ismini yashirgan: ' || (select count(*) from public.ny_letters where anon) || ')'
  || e'\n  Yozgan odamlar:      ' || (select count(*) from f)
  || e'\n  31-dekabrdagi xatlar: ' || (select count(*) from public.ny_letters where (created_at at time zone 'Asia/Tashkent')::date = '2026-12-31')
  || e'\n  Eng ko''p xat olgan quti: ' || coalesce((select max(n) from (select count(*) n from public.ny_letters group by owner) q), 0) || ' ta';
select e'\n🤖 23:59 DAGI BOT XABARI\n  Yetdi: ' || count(notified_at) || ' · yetmadi: ' || count(notify_error) || ' · kutyapti: ' || public._ny_pending() from public.ny_boxes;
select e'\n👥 MAKTUB ORQALI KELGAN YANGI ODAMLAR: ' || count(*)
  || e'\n  O''yin o''ynagan (1+): ' || pg_temp.pc(count(*) filter (where n >= 1), count(*))
  || e'\n  3+ o''yin:             ' || pg_temp.pc(count(*) filter (where n >= 3), count(*))
  || e'\n  10+ o''yin:            ' || pg_temp.pc(count(*) filter (where n >= 10), count(*))
  || e'\n  O''zi ham quti ochgan: ' || pg_temp.pc(count(*) filter (where box), count(*))
  || e'\n  Jami o''yinlari:       ' || coalesce(sum(n), 0)
  || e'\n  1 kundan keyin ham kirgan: ' || pg_temp.pc(count(*) filter (where created_at < now() - interval '2 days' and last_seen > created_at + interval '1 day'), count(*) filter (where created_at < now() - interval '2 days'))
  || ' — 2 kun oldin va undan avval kelgan ' || count(*) filter (where created_at < now() - interval '2 days') || ' kishidan'
  from p where via;
select e'\n⚖️  SHU KUNLARDA BOSHQA YO''LDAN KELGANLAR: ' || count(*)
  || e'\n  O''yin o''ynagan (1+): ' || pg_temp.pc(count(*) filter (where n >= 1), count(*))
  || e'\n  3+ o''yin:             ' || pg_temp.pc(count(*) filter (where n >= 3), count(*))
  || e'\n  1 kundan keyin ham kirgan: ' || pg_temp.pc(count(*) filter (where created_at < now() - interval '2 days' and last_seen > created_at + interval '1 day'), count(*) filter (where created_at < now() - interval '2 days'))
  from p where not via;
SQL

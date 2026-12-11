#!/bin/bash
# DAMEO Pass Season 02 "Winter City" + Rating Booster (Dec 12, 2026). Run BEFORE 13 Dec 00:00 Tashkent.
#   curl -s https://raw.githubusercontent.com/omadbek7109-lang/dameo/main/scripts/vps/season2.sh | bash
# 1) full database backup (/root/dameo-backups)  2) applies migration 0068  3) checks the result.
# The website part comes with the usual `dameo-update` afterwards.
set -euo pipefail
RAW=https://raw.githubusercontent.com/omadbek7109-lang/dameo/main
TS=$(date +%Y%m%d%H%M%S)
DB=$(docker ps --format '{{.Names}}' | grep -E '(^|[-_])db([-_][0-9]+)?$' | head -1 || true)
[ -n "$DB" ] || { echo "✗ baza konteyneri topilmadi"; exit 1; }
echo "• baza: $DB"

mkdir -p /root/dameo-backups
BK=/root/dameo-backups/before-season2-$TS.dump
docker exec "$DB" pg_dump -U postgres -d postgres -Fc > "$BK"
[ -s "$BK" ] || { echo "✗ zaxira bo'sh chiqdi — hech narsa o'zgartirilmadi"; exit 1; }
echo "✓ zaxira: $BK ($(du -h "$BK" | cut -f1))"

curl -fsS "$RAW/supabase/migrations/0068_pass_season2_rating_booster.sql" | docker exec -i "$DB" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q
echo "✓ SQL qo'shildi (0068)"

docker exec -i "$DB" psql -U postgres -d postgres -At -F ' | ' <<'SQL'
select 'mukofotlar: ' || string_agg(season || '-mavsum ' || n || ' ta', ', ') from (select season, count(*) n from public.pass_rewards group by 1 order by 1) x;
select 'XP 20-level: S1 ' || public._pass_level_xp(20, 1) || ', S2 ' || public._pass_level_xp(20, 2);
select 'hozirgi mavsum: ' || n || ' (tugaydi ' || to_char(t1 at time zone 'Asia/Tashkent', 'DD.MM HH24:MI') || ' Toshkent)' from public._pass_season();
select 'Event chipta hamyoni: ' || (select count(*) from public.event_tickets) || ' ta yozuv (tayyor)';
select 'S2 buyumlar: ' || string_agg(slug, ', ') from public.shop_items where slug like 's2-%';
SQL
echo "✓ Tayyor. Endi: dameo-update"
echo "  Zaxira shu yerda turadi: $BK (muammo bo'lsa Claudega yozing, birga qaytaramiz)"

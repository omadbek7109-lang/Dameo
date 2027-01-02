#!/bin/bash
# DAMEO 0106 (Jan 2, 2027): DAMEO Pass Season 03 "Muz va Olov" rewards. Run before 3 Jan 2027, 00:00 Tashkent.
#   curl -fsS https://raw.githubusercontent.com/omadbek7109-lang/dameo/main/scripts/vps/pass-s3.sh | bash
# 1) dameo-update (the pictures)  2) full database backup  3) the rewards, all or nothing. Season 02 is not changed. Safe to run twice.
set -euo pipefail
DB=$(docker ps --format '{{.Names}}' | grep -E '(^|[-_])db([-_][0-9]+)?$' | head -1 || true)
[ -n "$DB" ] || { echo "✗ baza konteyneri topilmadi"; exit 1; }
F=$(mktemp); trap 'rm -f "$F"' EXIT
curl -fsS "https://raw.githubusercontent.com/omadbek7109-lang/dameo/main/supabase/migrations/0106_pass_season3.sql" > "$F" || { echo "✗ fayl hali chiqmagan, 5 daqiqadan keyin qayta urining"; exit 1; }
dameo-update </dev/null
# every picture the rewards point to must be on the site
for n in $(grep -oE "pass/s3-[a-z0-9-]+\.webp" "$F" | sort -u) stones/s3-ice-fire.webp stones/s3-ice-fire-{w,wk,b,bk}.webp; do
  [ -s "/var/www/dameo.uz/$n" ] || { echo "✗ saytda $n rasmi yo'q — sovg'alar qo'shilmadi, rasmini Claudega yuboring"; exit 1; }
done
mkdir -p /root/dameo-backups
BK=/root/dameo-backups/before-pass3-$(date +%Y%m%d%H%M%S).dump
docker exec "$DB" pg_dump -U postgres -d postgres -Fc </dev/null > "$BK" || { echo "✗ zaxira olinmadi, sovg'alar qo'shilmadi — rasmini Claudega yuboring"; exit 1; }
[ -s "$BK" ] || { echo "✗ zaxira bo'sh chiqdi, sovg'alar qo'shilmadi"; exit 1; }
echo "✓ zaxira: $BK ($(du -h "$BK" | cut -f1))"
docker exec -i -e PGOPTIONS='-c client_min_messages=warning' "$DB" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -1 -q < "$F" \
  || { echo "✗ qo'shilmadi, bazada hech narsa o'zgarmadi — rasmini Claudega yuboring"; exit 1; }
docker exec "$DB" psql -U postgres -d postgres -At \
  -c "select '✓ 3-mavsum sovg''alari: ' || count(*) filter (where track = 'free') || ' ta bepul, ' || count(*) filter (where track = 'elite') || ' ta Premium' from public.pass_rewards where season = 3" \
  -c "select '• hozir ' || n || '-mavsum, tugashi: ' || to_char(t1 at time zone 'Asia/Tashkent', 'DD.MM.YYYY HH24:MI') || ' (Toshkent)' from public._pass_season()" \
  -c "select '• 3-mavsum Premiumiga 10% chegirma kodi bor o''yinchilar: ' || count(distinct user_id) from public.pass_perks where perk = 'promo_s03' and ends > now()" </dev/null

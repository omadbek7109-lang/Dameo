#!/bin/bash
# DAMEO 0102 (Jan 2, 2027): four new limited boards — first the site update (their pictures), then they go on sale.
#   curl -fsS https://raw.githubusercontent.com/omadbek7109-lang/dameo/main/scripts/vps/new-boards.sh | bash
# 1) dameo-update  2) full database backup (/root/dameo-backups)  3) migration 0102, all or nothing. Safe to run twice.
set -euo pipefail
DB=$(docker ps --format '{{.Names}}' | grep -E '(^|[-_])db([-_][0-9]+)?$' | head -1 || true)
[ -n "$DB" ] || { echo "✗ baza konteyneri topilmadi"; exit 1; }
dameo-update </dev/null
for n in qoplon ormon ametist sakura; do
  [ -s "/var/www/dameo.uz/boards/$n.webp" ] || { echo "✗ saytda $n doskasining rasmi yo'q — doskalar sotuvga chiqarilmadi, rasmini Claudega yuboring"; exit 1; }
done
mkdir -p /root/dameo-backups
BK=/root/dameo-backups/before-boards-$(date +%Y%m%d%H%M%S).dump
docker exec "$DB" pg_dump -U postgres -d postgres -Fc </dev/null > "$BK" || { echo "✗ zaxira olinmadi, doskalar qo'shilmadi — rasmini Claudega yuboring"; exit 1; }
[ -s "$BK" ] || { echo "✗ zaxira bo'sh chiqdi, doskalar qo'shilmadi"; exit 1; }
echo "✓ zaxira: $BK ($(du -h "$BK" | cut -f1))"
F=$(mktemp); trap 'rm -f "$F"' EXIT
curl -fsS "https://raw.githubusercontent.com/omadbek7109-lang/dameo/main/supabase/migrations/0102_new_boards.sql" > "$F"
docker exec -i "$DB" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -1 -q < "$F" || { echo "✗ qo'shilmadi, hech narsa o'zgarmadi — rasmini Claudega yuboring"; exit 1; }
echo "✓ yangi doskalar sotuvda:"
docker exec "$DB" psql -U postgres -d postgres -At -c "select '   • ' || i.name_uz || ' — ' || i.price || ' coin, ' || (s.supply - s.sold) || '/' || s.supply || ' dona qoldi' from public.board_inventory s join public.shop_items i on i.slug = s.slug where s.slug in ('qoplon-board','ormon-board','ametist-board','sakura-board') order by i.sort" </dev/null

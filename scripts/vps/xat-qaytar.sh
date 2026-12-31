#!/bin/bash
# DAMEO 0096: "Shikoyat" no longer removes a New Year letter; the letters hidden by it are back. Then the site update.
#   curl -fsS https://raw.githubusercontent.com/omadbek7109-lang/dameo/main/scripts/vps/xat-qaytar.sh | bash
set -euo pipefail
RAW=${DAMEO_RAW:-https://raw.githubusercontent.com/omadbek7109-lang/dameo/main}
DB=$(docker ps --format '{{.Names}}' | grep -E '(^|[-_])db([-_][0-9]+)?$' | head -1 || true)
[ -n "$DB" ] || { echo "✗ baza konteyneri topilmadi"; exit 1; }
q() { docker exec "$DB" psql -U postgres -d postgres -tA -c "$1" </dev/null; }
F=$(mktemp); trap 'rm -f "$F"' EXIT
curl -fsS "$RAW/supabase/migrations/0096_newyear_report_keep.sql" -o "$F"
docker exec -i "$DB" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q -1 < "$F" || { echo "✗ o'tmadi, hech narsa o'zgarmadi — rasmini Claudega yuboring"; exit 1; }
# proof: every box shows exactly as many letters as the table holds
BAD=$(q "select count(*) from ny_boxes b where (public._ny_box(b.owner)->>'count')::int <> (select count(*) from ny_letters l where l.owner = b.owner) or json_array_length(public._ny_box(b.owner)->'letters') <> (select count(*) from ny_letters l where l.owner = b.owner)")
[ "$BAD" = 0 ] || { echo "✗ tekshiruv o'tmadi ($BAD ta quti) — Claudega yozing"; exit 1; }
q "select '✓ qaytarilgan maktublar: ' || count(*) || ' ta, ' || count(distinct owner) || ' ta o''yinchida' from ny_letters where reported_at is not null"
if command -v dameo-update >/dev/null; then dameo-update </dev/null; else echo "Endi: dameo-update"; fi
echo "✓ Tayyor: Shikoyat bosilsa ham maktub o'chmaydi"

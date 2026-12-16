#!/bin/bash
# DAMEO 0077: virtual players' ratings move with their games + a new name after every 5 games. Only the database functions
# change (in one transaction: on an error nothing is changed). No dameo-update needed.
set -euo pipefail
RAW=https://raw.githubusercontent.com/omadbek7109-lang/dameo/${1:-main}
DB=$(docker ps --format '{{.Names}}' | grep -E '(^|[-_])db([-_][0-9]+)?$' | head -1 || true)
[ -n "$DB" ] || { echo "✗ baza konteyneri topilmadi"; exit 1; }
F=$(mktemp); trap 'rm -f "$F"' EXIT
curl -fsS "$RAW/supabase/migrations/0077_virtual_rating_names.sql" -o "$F"
docker exec -i "$DB" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q -1 < "$F"
echo "✓ 0077 qo'shildi"
docker exec "$DB" psql -U postgres -d postgres -c "select nickname, level, rating, games_since_rename as oyin from public.virtual_players where enabled order by rating desc" </dev/null
docker exec "$DB" psql -U postgres -d postgres -tA -c "select case when count(*) = 1 then '✓ nom almashtirish ishga tushdi (har daqiqa tekshiradi)' else '✗ cron ishi topilmadi — Claudega yozing' end from cron.job where jobname = 'dameo-virtual-rename'" </dev/null

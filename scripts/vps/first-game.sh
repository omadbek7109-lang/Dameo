#!/bin/bash
# DAMEO 0085: a new player's very first online game is against an easy virtual player. Database only (then dameo-update).
set -euo pipefail
RAW=https://raw.githubusercontent.com/omadbek7109-lang/dameo/${1:-main}
DB=$(docker ps --format '{{.Names}}' | grep -E '(^|[-_])db([-_][0-9]+)?$' | head -1 || true)
[ -n "$DB" ] || { echo "✗ baza konteyneri topilmadi"; exit 1; }
F=$(mktemp); trap 'rm -f "$F"' EXIT
curl -fsS "$RAW/supabase/migrations/0085_first_game.sql" -o "$F"
docker exec -i "$DB" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q -1 < "$F" || { echo "✗ qo'shilmadi, hech narsa o'zgarmadi — rasmini Claudega yuboring"; exit 1; }
docker exec "$DB" psql -U postgres -d postgres -tA -c "select case when position('first_game' in pg_get_functiondef('public.quick_match(integer)'::regprocedure)) > 0 and position('0085' in pg_get_functiondef('public.virtual_match(integer)'::regprocedure)) > 0 then '✓ tayyor: birinchi onlayn o''yin oson virtual raqib bilan' else '✗ qo''shilmadi — Claudega yozing' end" </dev/null

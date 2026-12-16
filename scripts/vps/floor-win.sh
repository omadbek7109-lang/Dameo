#!/bin/bash
# DAMEO 0078: beating a player at the rating floor (100) gives at least +10. One database function; no dameo-update needed.
set -euo pipefail
RAW=https://raw.githubusercontent.com/omadbek7109-lang/dameo/${1:-main}
DB=$(docker ps --format '{{.Names}}' | grep -E '(^|[-_])db([-_][0-9]+)?$' | head -1 || true)
[ -n "$DB" ] || { echo "✗ baza konteyneri topilmadi"; exit 1; }
F=$(mktemp); trap 'rm -f "$F"' EXIT
curl -fsS "$RAW/supabase/migrations/0078_win_vs_floor_rating.sql" -o "$F"
docker exec -i "$DB" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q -1 < "$F" || { echo "✗ qo'shilmadi, hech narsa o'zgarmadi — rasmini Claudega yuboring"; exit 1; }
docker exec "$DB" psql -U postgres -d postgres -tA -c "select case when position('0078' in pg_get_functiondef('public.apply_match_result(uuid)'::regprocedure)) > 0 then '✓ tayyor: 100 ochkoli raqibni yutganga ham +10 beriladi' else '✗ qo''shilmadi — Claudega yozing' end" </dev/null

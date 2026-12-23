#!/bin/bash
# DAMEO 0087: top players cannot challenge Levels 1-5 from the list either. Database only (then dameo-update for the text).
set -euo pipefail
RAW=https://raw.githubusercontent.com/omadbek7109-lang/dameo/${1:-main}
DB=$(docker ps --format '{{.Names}}' | grep -E '(^|[-_])db([-_][0-9]+)?$' | head -1 || true)
[ -n "$DB" ] || { echo "✗ baza konteyneri topilmadi"; exit 1; }
F=$(mktemp); trap 'rm -f "$F"' EXIT
curl -fsS "$RAW/supabase/migrations/0087_challenge_level_gap.sql" -o "$F"
docker exec -i "$DB" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q -1 < "$F" || { echo "✗ qo'shilmadi, hech narsa o'zgarmadi — rasmini Claudega yuboring"; exit 1; }
docker exec "$DB" psql -U postgres -d postgres -tA -c "select case when position('_level_gap' in pg_get_functiondef('public.send_challenge(uuid)'::regprocedure)) > 0 and position('_level_gap' in pg_get_functiondef('public.lobby()'::regprocedure)) > 0 then '✓ Taklif: kuchlilar 5-levelgacha bo''lganlarga taklif yubora olmaydi' else '✗ qo''shilmadi — Claudega yozing' end" </dev/null
docker exec "$DB" psql -U postgres -d postgres -tA -c "select case when position('metop' in pg_get_functiondef('public.quick_match(integer)'::regprocedure)) > 0 then '✓ tezkor qidiruv qoidasi ham joyida' else '✗ tezkor qidiruv eski holatda — Claudega yozing' end" </dev/null

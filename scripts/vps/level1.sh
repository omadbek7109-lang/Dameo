#!/bin/bash
# DAMEO 0089: Level 1 -> 2 is easier (a win x1.5, a loss half) + 0088 ("Taklif" open to everyone). Database only.
set -euo pipefail
RAW=https://raw.githubusercontent.com/omadbek7109-lang/dameo/${1:-main}
DB=$(docker ps --format '{{.Names}}' | grep -E '(^|[-_])db([-_][0-9]+)?$' | head -1 || true)
[ -n "$DB" ] || { echo "✗ baza konteyneri topilmadi"; exit 1; }
F=$(mktemp); trap 'rm -f "$F"' EXIT
curl -fsS "$RAW/supabase/migrations/0088_challenge_open.sql" -o "$F"
curl -fsS "$RAW/supabase/migrations/0089_level1_easier.sql" >> "$F"
docker exec -i "$DB" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q -1 < "$F" || { echo "✗ qo'shilmadi, hech narsa o'zgarmadi — rasmini Claudega yuboring"; exit 1; }
docker exec "$DB" psql -U postgres -d postgres -tA -c "select case when position('_level_gap' in pg_get_functiondef('public.send_challenge(uuid)'::regprocedure)) = 0 and position('_level_gap' in pg_get_functiondef('public.lobby()'::regprocedure)) = 0 then '✓ Taklif hammaga ochiq' else '✗ qo''shilmadi — Claudega yozing' end" </dev/null
docker exec "$DB" psql -U postgres -d postgres -tA -c "select case when position('metop' in pg_get_functiondef('public.quick_match(integer)'::regprocedure)) > 0 then '✓ tezkor qidiruv qoidasi ham joyida' else '✗ tezkor qidiruv eski holatda — Claudega yozing' end" </dev/null
docker exec "$DB" psql -U postgres -d postgres -tA -c "select case when position('0089' in pg_get_functiondef('public.apply_match_result(uuid)'::regprocedure)) > 0 then '✓ 1-level: yutuq 1.5 barobar, yutqazish yarmi' else '✗ 1-level qo''shilmadi — Claudega yozing' end" </dev/null

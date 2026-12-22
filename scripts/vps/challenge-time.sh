#!/bin/bash
# DAMEO 0083: a lobby challenge plays with the time the challenged player picked (3 / 5 / 8 min), not always 3. Database only.
set -euo pipefail
RAW=https://raw.githubusercontent.com/omadbek7109-lang/dameo/${1:-main}
DB=$(docker ps --format '{{.Names}}' | grep -E '(^|[-_])db([-_][0-9]+)?$' | head -1 || true)
[ -n "$DB" ] || { echo "✗ baza konteyneri topilmadi"; exit 1; }
F=$(mktemp); trap 'rm -f "$F"' EXIT
curl -fsS "$RAW/supabase/migrations/0083_challenge_time_control.sql" -o "$F"
docker exec -i "$DB" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q -1 < "$F" || { echo "✗ qo'shilmadi, hech narsa o'zgarmadi — rasmini Claudega yuboring"; exit 1; }
docker exec "$DB" psql -U postgres -d postgres -tA -c "select case when position('c.time_control' in pg_get_functiondef('public.respond_challenge(uuid,boolean)'::regprocedure)) > 0 then '✓ tayyor: taklif qilingan o''yin tanlangan vaqt (3/5/8 daqiqa) bilan boshlanadi' else '✗ qo''shilmadi — Claudega yozing' end" </dev/null

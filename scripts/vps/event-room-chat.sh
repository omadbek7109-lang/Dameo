#!/bin/bash
# DAMEO 0079: chat inside online Event games (database functions only, in one transaction), then dameo-update for the app.
set -euo pipefail
RAW=https://raw.githubusercontent.com/omadbek7109-lang/dameo/${1:-main}
DB=$(docker ps --format '{{.Names}}' | grep -E '(^|[-_])db([-_][0-9]+)?$' | head -1 || true)
[ -n "$DB" ] || { echo "✗ baza konteyneri topilmadi"; exit 1; }
F=$(mktemp); trap 'rm -f "$F"' EXIT
curl -fsS "$RAW/supabase/migrations/0079_event_room_chat.sql" -o "$F"
echo "notify pgrst, 'reload schema';" >> "$F"
docker exec -i "$DB" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q -1 < "$F" || { echo "✗ qo'shilmadi, hech narsa o'zgarmadi — rasmini Claudega yuboring"; exit 1; }
docker exec "$DB" psql -U postgres -d postgres -tA -c "select case when to_regprocedure('public.event_room_chat(text,text,text)') is not null then '✓ Event chati serverda tayyor. Endi: dameo-update' else '✗ qo''shilmadi — Claudega yozing' end" </dev/null

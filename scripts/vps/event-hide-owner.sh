#!/bin/bash
# DAMEO 0101 (Jan 2, 2027): the owner is not shown in the weekly rating of the Event games (and cannot win it).
#   curl -fsS https://raw.githubusercontent.com/omadbek7109-lang/dameo/main/scripts/vps/event-hide-owner.sh | bash
# Changes one function, no data; no site update needed. Safe to run twice.
set -euo pipefail
DB=$(docker ps --format '{{.Names}}' | grep -E '(^|[-_])db([-_][0-9]+)?$' | head -1 || true)
[ -n "$DB" ] || { echo "✗ baza konteyneri topilmadi"; exit 1; }
F=$(mktemp); trap 'rm -f "$F"' EXIT
curl -fsS "https://raw.githubusercontent.com/omadbek7109-lang/dameo/main/supabase/migrations/0101_event_week_owner.sql" > "$F"
docker exec -i "$DB" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -1 -q < "$F" || { echo "✗ qo'shilmadi, hech narsa o'zgarmadi — rasmini Claudega yuboring"; exit 1; }
echo "✓ tayyor. Event haftalik reytingida ko'rinmaydigan akkaunt:"
docker exec "$DB" psql -U postgres -d postgres -At -c "select '   • ' || username from public.profiles where public.admin_role_of(id) = 'super_admin'" </dev/null
echo "Hozirgi TOP 3:"
docker exec "$DB" psql -U postgres -d postgres -At -c "select '   ' || b.rank || '. ' || p.username || ' — ' || b.points || ' ball' from public._event_board(public._event_week(now())) b join public.profiles p on p.id = b.user_id where b.rank <= 3 order by b.rank" </dev/null

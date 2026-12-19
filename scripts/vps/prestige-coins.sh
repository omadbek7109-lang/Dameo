#!/bin/bash
# DAMEO 0081: 3 000 coins for Prestige I (who has it now gets it once; later it is automatic), then the site update.
#   curl -s https://raw.githubusercontent.com/omadbek7109-lang/dameo/main/scripts/vps/prestige-coins.sh | bash
set -euo pipefail
DB=$(docker ps --format '{{.Names}}' | grep -E '(^|[-_])db([-_][0-9]+)?$' | head -1 || true)
[ -n "$DB" ] || { echo "✗ baza konteyneri topilmadi"; exit 1; }
curl -fsS https://raw.githubusercontent.com/omadbek7109-lang/dameo/main/supabase/migrations/0081_prestige_reward1.sql -o /tmp/0081.sql
docker exec -i "$DB" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -1 -q -P footer=off < /tmp/0081.sql
dameo-update </dev/null

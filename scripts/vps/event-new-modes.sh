#!/bin/bash
# DAMEO 0093: Event gets Ikki Tanlov, Taqdir G'ildiragi and Sirli mina: database, the bot's room message, then the site.
#   curl -fsS https://raw.githubusercontent.com/omadbek7109-lang/dameo/main/scripts/vps/event-new-modes.sh | bash
# Safe to run twice. If the database step fails, nothing else is changed.
set -euo pipefail
DB=$(docker ps --format '{{.Names}}' | grep -E '(^|[-_])db([-_][0-9]+)?$' | head -1 || true)
[ -n "$DB" ] || { echo "✗ baza konteyneri topilmadi"; exit 1; }
F=$(mktemp); trap 'rm -f "$F"' EXIT
cat > "$F" <<'SQL'
-- DAMEO 0093 (Dec 26, 2026): three new Event modes — Ikki Tanlov (choice), Taqdir G'ildiragi (wheel), Sirli mina (mine).
-- Every server check (event_enter, event_room_create, Arena chat invites, table checks) asks _ticket_cost, so only this
-- list changes: 2 tickets each. The old modes keep their prices. Needed BEFORE the site update; safe to run twice.
create or replace function public._ticket_cost(p_mode text) returns int
language sql immutable set search_path = public as $$
  select case p_mode when 'kings' then 1 when 'reverse' then 1 when 'quiz' then 2 when 'bomb' then 2 when 'fog' then 2
                     when 'trivia' then 5 when 'choice' then 2 when 'wheel' then 2 when 'mine' then 2 end
$$;
SQL
docker exec -i "$DB" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q -1 < "$F" || { echo "✗ qo'shilmadi, hech narsa o'zgarmadi — rasmini Claudega yuboring"; exit 1; }
R=$(docker exec "$DB" psql -U postgres -d postgres -tA -c "select string_agg(m || '=' || coalesce(public._ticket_cost(m)::text, '-'), ' ' order by o) from unnest(array['kings','reverse','quiz','bomb','fog','trivia','choice','wheel','mine']) with ordinality t(m, o)" </dev/null)
[ "$R" = "kings=1 reverse=1 quiz=2 bomb=2 fog=2 trivia=5 choice=2 wheel=2 mine=2" ] || { echo "✗ narxlar kutilgandek emas: $R — rasmini Claudega yuboring"; exit 1; }
echo "✓ server 3 ta yangi rejimni taniydi (2 tadan chipta)"
# the bot's "someone wants to play" message: the names of the new modes (without this it shows their short ids)
P=$(find "${DAMEO_DIR:-/opt/dameo}" -path "*functions/payments/index.ts" 2>/dev/null | grep -v node_modules | head -1 || true)
FN=$(docker ps --format '{{.Names}}' | grep -E 'edge-functions|functions' | head -1 || true)
if [ -n "$P" ] && [ -n "$FN" ] && ! grep -q "Sirli mina" "$P" && grep -q "trivia: 'Meni qanchalar bilasan?' };" "$P"; then
  cp "$P" "$HOME/payments-$(date +%Y%m%d%H%M%S).bak.ts"
  sed -i "s/trivia: 'Meni qanchalar bilasan?' };/trivia: 'Meni qanchalar bilasan?', choice: 'Ikki Tanlov', wheel: \"Taqdir G'ildiragi\", mine: 'Sirli mina' };/" "$P"
  docker restart "$FN" >/dev/null
fi
if [ -n "$P" ] && grep -q "Sirli mina" "$P"; then echo "✓ bot xabarida yangi nomlar bor"; else echo "• bot xabarida nomlar qisqa ko'rinadi (o'yinga ta'siri yo'q) — Claudega ayting"; fi
dameo-update </dev/null

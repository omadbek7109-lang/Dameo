#!/bin/bash
# DAMEO 0090: long Arena chat messages for the owner and one more account, then the site update.
#   curl -fsS https://raw.githubusercontent.com/omadbek7109-lang/dameo/main/scripts/vps/chat-long.sh | bash -s -- 'NAME'
# NAME = the second account's DAMEO name or Telegram ID (the owner is always allowed).
set -euo pipefail
WHO="${1:-}"; WHO="${WHO#@}"
[ -n "$WHO" ] || { echo "✗ ikkinchi akkaunt nomini yozing: ... | bash -s -- 'NOM'"; exit 1; }
DB=$(docker ps --format '{{.Names}}' | grep -E '(^|[-_])db([-_][0-9]+)?$' | head -1 || true)
[ -n "$DB" ] || { echo "✗ baza konteyneri topilmadi"; exit 1; }
PSQL=(docker exec -i "$DB" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -At -v who="$WHO")
IDS=$("${PSQL[@]}" <<< "select id from public.profiles where tg_id::text = :'who' or lower(username) = lower(:'who');")
N=$(printf '%s' "$IDS" | grep -c . || true)
[ "$N" = 1 ] || { echo "✗ '$WHO' bo'yicha $N ta akkaunt topildi, hech narsa o'zgarmadi. Telegram ID bilan urinib ko'ring"; exit 1; }
F=$(mktemp); trap 'rm -f "$F"' EXIT
curl -fsS https://raw.githubusercontent.com/omadbek7109-lang/dameo/main/supabase/migrations/0090_arena_chat_long.sql -o "$F"
docker exec -i "$DB" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -1 -q < "$F" || { echo "✗ qo'shilmadi, hech narsa o'zgarmadi — rasmini Claudega yuboring"; exit 1; }
docker exec "$DB" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q -c "insert into public.chat_long_users (user_id) values ('$IDS') on conflict do nothing" </dev/null
echo "✓ server tayyor. Uzun xabar yubora oladiganlar:"
docker exec "$DB" psql -U postgres -d postgres -At -c "select '   • ' || username from public.profiles where public._achat_limit(id) > 200" </dev/null
dameo-update </dev/null

#!/bin/bash
# DAMEO 0082: the owner may send links / @usernames in the Arena chat (one database function), then the site update.
#   curl -fsS https://raw.githubusercontent.com/omadbek7109-lang/dameo/main/scripts/vps/chat-owner-links.sh | bash
set -euo pipefail
DB=$(docker ps --format '{{.Names}}' | grep -E '(^|[-_])db([-_][0-9]+)?$' | head -1 || true)
[ -n "$DB" ] || { echo "✗ baza konteyneri topilmadi"; exit 1; }
F=$(mktemp); trap 'rm -f "$F"' EXIT
curl -fsS https://raw.githubusercontent.com/omadbek7109-lang/dameo/main/supabase/migrations/0082_arena_chat_owner_links.sql -o "$F"
docker exec -i "$DB" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -1 -q < "$F" || { echo "✗ qo'shilmadi, hech narsa o'zgarmadi — rasmini Claudega yuboring"; exit 1; }
echo "✓ server tayyor: chatda havolani faqat siz yubora olasiz"
dameo-update </dev/null

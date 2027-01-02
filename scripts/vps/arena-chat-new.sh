#!/bin/bash
# DAMEO 0097 - 0100 (Jan 2, 2027): the new Arena chat — edit own messages, "… yozmoqda", "@" for answers, pinned messages and
# the moderators' history — then the site update.
#   curl -fsS https://raw.githubusercontent.com/omadbek7109-lang/dameo/main/scripts/vps/arena-chat-new.sh | bash
# 1) full database backup (/root/dameo-backups)  2) migrations 0097 - 0100, all or nothing  3) dameo-update. Safe to run twice.
set -euo pipefail
DB=$(docker ps --format '{{.Names}}' | grep -E '(^|[-_])db([-_][0-9]+)?$' | head -1 || true)
[ -n "$DB" ] || { echo "✗ baza konteyneri topilmadi"; exit 1; }
mkdir -p /root/dameo-backups
BK=/root/dameo-backups/before-chat-$(date +%Y%m%d%H%M%S).dump
docker exec "$DB" pg_dump -U postgres -d postgres -Fc </dev/null > "$BK" || { echo "✗ zaxira olinmadi, hech narsa o'zgarmadi — rasmini Claudega yuboring"; exit 1; }
[ -s "$BK" ] || { echo "✗ zaxira bo'sh chiqdi, hech narsa o'zgarmadi"; exit 1; }
echo "✓ zaxira: $BK ($(du -h "$BK" | cut -f1))"
F=$(mktemp); trap 'rm -f "$F"' EXIT
for M in 0097_arena_chat_edit_typing 0098_arena_chat_answers 0099_arena_chat_moderation 0100_arena_chat_150; do
  curl -fsS "https://raw.githubusercontent.com/omadbek7109-lang/dameo/main/supabase/migrations/$M.sql" >> "$F"; echo >> "$F"
done
docker exec -i -e PGOPTIONS='-c client_min_messages=warning' "$DB" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -1 -q < "$F" \
  || { echo "✗ qo'shilmadi, hech narsa o'zgarmadi — rasmini Claudega yuboring"; exit 1; }
echo "✓ server tayyor: xabarni tahrirlash, \"yozmoqda\", @, qadash va chat tarixi"
dameo-update </dev/null

#!/bin/bash
# DAMEO 0090 - 0092: @dameo_moderator may send long Arena chat messages, is shown as "Moderator", not online, no rating, then the site update.
#   curl -fsS https://raw.githubusercontent.com/omadbek7109-lang/dameo/main/scripts/vps/chat-moderator.sh | bash
# Safe to run twice (also after chat-long.sh).
set -euo pipefail
TG="${1:-8905814875}"; [[ "$TG" =~ ^[0-9]+$ ]] || { echo "✗ Telegram ID faqat raqam bo'lsin"; exit 1; }
DB=$(docker ps --format '{{.Names}}' | grep -E '(^|[-_])db([-_][0-9]+)?$' | head -1 || true)
[ -n "$DB" ] || { echo "✗ baza konteyneri topilmadi"; exit 1; }
F=$(mktemp); trap 'rm -f "$F"' EXIT
for M in 0090_arena_chat_long 0091_arena_chat_moderator 0092_moderator_private; do
  curl -fsS "https://raw.githubusercontent.com/omadbek7109-lang/dameo/main/supabase/migrations/$M.sql" >> "$F"; echo >> "$F"
done
echo "insert into public.chat_long_users (user_id) select id from public.profiles where tg_id = $TG on conflict do nothing;" >> "$F"
echo "update public.profiles set last_seen = now() - interval '1 hour' where last_seen > now() - interval '1 hour' and tg_id = $TG;" >> "$F"
docker exec -i "$DB" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -1 -q < "$F" || { echo "✗ qo'shilmadi, hech narsa o'zgarmadi — rasmini Claudega yuboring"; exit 1; }
echo "✓ server tayyor. Uzun xabar yubora oladiganlar:"
docker exec "$DB" psql -U postgres -d postgres -At -c "select '   • ' || p.username || case when u.user_id is not null then ' (Moderator)' else '' end from public.profiles p left join public.chat_long_users u on u.user_id = p.id where public._achat_limit(p.id) > 200" </dev/null
dameo-update </dev/null

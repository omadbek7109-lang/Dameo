#!/bin/bash
# DAMEO: Season 02 Pass (0068) + Event with tickets and online rooms + Arena chat (0069) — Dec 12, 2026.
#   curl -s https://raw.githubusercontent.com/omadbek7109-lang/dameo/main/scripts/vps/event-chat.sh | bash
# 1) full database backup  2) migrations 0068 + 0069 (both safe to run again)
# 3) bot functions: payments + telegram-bot (Stars ticket packs) — backups kept, replaced only if the server copy is the
#    one from GitHub (if someone changed it on the server, it is left alone and the script says so)
# 4) restarts the functions container. The website comes with the usual `dameo-update` afterwards.
set -euo pipefail
RAW=https://raw.githubusercontent.com/omadbek7109-lang/dameo/main
OLD=https://raw.githubusercontent.com/omadbek7109-lang/dameo/3e5868ea9a1ac556357d8ee92645f20be1286b98
MID=https://raw.githubusercontent.com/omadbek7109-lang/dameo/730dbd1
TS=$(date +%Y%m%d%H%M%S)
DB=$(docker ps --format '{{.Names}}' | grep -E '(^|[-_])db([-_][0-9]+)?$' | head -1 || true)
FN=$(docker ps --format '{{.Names}}' | grep -E 'edge-functions|functions' | head -1 || true)
[ -n "$DB" ] || { echo "✗ baza konteyneri topilmadi"; exit 1; }
[ -n "$FN" ] || { echo "✗ functions konteyneri topilmadi"; exit 1; }
echo "• baza: $DB | functions: $FN"

# 1) backup
mkdir -p /root/dameo-backups
BK=/root/dameo-backups/before-event-chat-$TS.dump
docker exec "$DB" pg_dump -U postgres -d postgres -Fc > "$BK"
[ -s "$BK" ] || { echo "✗ zaxira bo'sh chiqdi — hech narsa o'zgartirilmadi"; exit 1; }
echo "✓ zaxira: $BK ($(du -h "$BK" | cut -f1))"

# 2) migrations
for m in 0068_pass_season2_rating_booster 0069_event_arena_chat 0070_event_rooms 0071_prestige_tournaments 0072_afsona_matchmaking 0073_event_room_relay; do
  curl -fsS "$RAW/supabase/migrations/$m.sql" | docker exec -i -e PGOPTIONS='-c client_min_messages=warning' "$DB" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q
  echo "✓ SQL: $m"
done
docker exec -i "$DB" psql -U postgres -d postgres -At <<'SQL'
select '  Pass mukofotlari: ' || string_agg(season || '-mavsum ' || n || ' ta', ', ') from (select season, count(*) n from public.pass_rewards group by 1 order by 1) x;
select '  hozirgi mavsum: ' || n || ' (tugaydi ' || to_char(t1 at time zone 'Asia/Tashkent', 'DD.MM HH24:MI') || ' Toshkent)' from public._pass_season();
select '  Event: chipta narxlari kings ' || public._ticket_cost('kings') || ', quiz ' || public._ticket_cost('quiz') || ', trivia ' || public._ticket_cost('trivia');
select '  Arena chat: jadval tayyor (' || count(*) || ' xabar)' from public.arena_chat_messages;
select '  jonli yangilanish rejimi: ' || mode from public.rt_settings;
select '  Afsonalar: ' || coalesce(string_agg(p.username || ' Prestige ' || s.level || ' (' || s.points || ' PO)', ', '), 'hali yo''q') from public.prestige s join public.profiles p on p.id = s.user_id;
SQL

# 3) bot functions (Stars ticket packs)
for f in payments telegram-bot; do
  P=$(find /opt/dameo -path "*functions/$f/index.ts" 2>/dev/null | grep -v node_modules | head -1 || true)
  if [ -z "$P" ]; then echo "⚠ $f/index.ts topilmadi — Stars bilan chipta sotish ishlamaydi (qolgani ishlaydi)"; continue; fi
  curl -fsS "$OLD/supabase/functions/$f/index.ts" -o /tmp/$f.old.ts
  curl -fsS "$MID/supabase/functions/$f/index.ts" -o /tmp/$f.mid.ts
  curl -fsS "$RAW/supabase/functions/$f/index.ts" -o /tmp/$f.new.ts
  [ -s /tmp/$f.new.ts ] || { echo "✗ $f yuklanmadi"; exit 1; }
  if cmp -s "$P" /tmp/$f.new.ts; then echo "• $f allaqachon yangi"; continue; fi
  if ! cmp -s "$P" /tmp/$f.old.ts && ! cmp -s "$P" /tmp/$f.mid.ts; then
    echo "⚠ $f serverda qo'lda o'zgartirilgan — tegmadim. Stars bilan chipta sotish uchun Claudega yozing."
    continue
  fi
  cp "$P" "$P.bak-$TS"
  mv /tmp/$f.new.ts "$P"
  echo "✓ $f yangilandi (zaxira: $P.bak-$TS)"
done
docker restart "$FN" >/dev/null
echo "✓ $FN qayta ishga tushirildi."
echo "✓ Tayyor. Endi: dameo-update"
echo "  Zaxira: $BK (muammo bo'lsa Claudega yozing, birga qaytaramiz)"

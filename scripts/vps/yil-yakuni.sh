#!/bin/bash
# DAMEO 0095: "2026-yil yakuni" — the player's year in numbers (#/yil), the picture for the Telegram story and the message to a friend.
#   curl -fsS https://raw.githubusercontent.com/omadbek7109-lang/dameo/main/scripts/vps/yil-yakuni.sh | bash
# 1) one read-only function in the database (no table, coin, rating or game is touched)
# 2) the new newyear-notify function: it keeps the pictures and prepares the message with buttons. The same function sends the
#    "your box is open" message on 31 December at 23:59, so its answer is checked and the old file is put back if anything is wrong.
# 3) the site (dameo-update)  4) a real test: a picture as large as a card goes in and must be readable from outside
# Players see the page from 31 December 00:00 (Tashkent); before that only by the link t.me/Dameo_game?startapp=yil
# No message is sent to anybody here: that is yil-xabar.sh. Safe to run twice.
set -euo pipefail
RAW=${DAMEO_RAW:-https://raw.githubusercontent.com/omadbek7109-lang/dameo/main}; API=${DAMEO_API:-https://api.dameo.uz}; W=${DAMEO_WAIT:-4}
SHA_SQL=3907596d37a75e2a6e102ea6854d9f541904a6a70b1d076ba98dc1428352f9d6
SHA_FN=3dbcddbd1ad48f78e7c2269aee7d684d601f788b866c3efbd20cd82e6d7a3119
DB=$(docker ps --format '{{.Names}}' | grep -E '(^|[-_])db([-_][0-9]+)?$' | head -1 || true)
FN=$(docker ps --format '{{.Names}}' | grep -E 'edge-functions|functions' | head -1 || true)
[ -n "$DB" ] && [ -n "$FN" ] || { echo "✗ baza yoki functions konteyneri topilmadi — hech narsa o'zgarmadi"; exit 1; }
F=$(find "${DAMEO_DIR:-/opt/dameo}" -path "*functions/newyear-notify/index.ts" 2>/dev/null | grep -v node_modules | head -1 || true)
[ -n "$F" ] || { echo "✗ newyear-notify fayli topilmadi — hech narsa o'zgarmadi, Claudega yozing"; exit 1; }
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
curl -fsS "$RAW/supabase/migrations/0095_year_recap.sql" -o "$T/m.sql"
curl -fsS "$RAW/supabase/functions/newyear-notify/index.ts" -o "$T/n.ts"
[ "$(sha256sum "$T/m.sql" | cut -d' ' -f1)" = "$SHA_SQL" ] && [ "$(sha256sum "$T/n.ts" | cut -d' ' -f1)" = "$SHA_FN" ] ||
  { echo "✗ GitHub'dan fayllar hali to'liq kelmadi — hech narsa o'zgarmadi, 5 daqiqadan keyin qayta bajaring"; exit 1; }
docker exec -i "$DB" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q -1 < "$T/m.sql" || { echo "✗ baza yangilanmadi, hech narsa o'zgarmadi — rasmini Claudega yuboring"; exit 1; }
q() { docker exec "$DB" psql -U postgres -d postgres -tA -c "$1" </dev/null; }
echo "✓ baza tayyor (sizning o'yinlaringiz: $(q "select coalesce((select public._year_recap(id)->>'games' from public.profiles where tg_id = ${OWNER_TG:-7550418397}), '0')") ta)"

ask() { curl -sS -m 30 -X POST -H 'Content-Type: application/json' -d "$1" "$API/functions/v1/newyear-notify" 2>/dev/null || true; }
alive() { local i r=""; for i in 1 2 3 4 5 6; do r=$(ask '{}'); case "$r" in *'"ok":true'*) return 0;; esac; sleep "$W"; done; LAST=$r; return 1; }
LAST=""
if cmp -s "$T/n.ts" "$F"; then echo "✓ server funksiyasi allaqachon yangi"; else
  B="$HOME/newyear-notify-$(date +%Y%m%d%H%M%S).bak.ts"; cp "$F" "$B"
  cat "$T/n.ts" > "$F"; docker restart "$FN" >/dev/null; sleep "$W"
  if alive; then echo "✓ server funksiyasi yangilandi, 23:59 xabarchisi joyida"; else
    cat "$B" > "$F"; docker restart "$FN" >/dev/null; sleep "$W"
    echo "✗ yangi funksiya javob bermadi (${LAST:0:140}) — eski holatiga qaytardim. Rasmini Claudega yuboring"; alive && echo "✓ 23:59 xabarchisi ishlayapti"; exit 1
  fi
fi
dameo-update </dev/null

# the whole way of a picture, with the server's own key (it goes to curl through a pipe and is not shown anywhere)
KEY=$(docker exec "$FN" printenv SUPABASE_SERVICE_ROLE_KEY </dev/null 2>/dev/null | tr -d '\r\n' || true)
JPG=/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDABQODxIPDRQSEBIXFRQYHjIhHhwcHj0sLiQySUBMS0dARkVQWnNiUFVtVkVGZIhlbXd7gYKBTmCNl4x9lnN+gXz/2wBDARUXFx4aHjshITt8U0ZTfHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHz/wAARCAAQABADASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAwT/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCWAUjf/9k=
# as large as a real card (about 460 KB), so a size limit on the way would show too
{ printf '{"action":"year","kind":"story","image":"'; { printf '%s' "$JPG" | base64 -d; head -c 460000 /dev/zero; } | base64 -w0; printf '"}'; } > "$T/pic.json"
R=""; U=""
for i in 1 2 3; do
  R=$(printf 'header = "Authorization: Bearer %s"\n' "$KEY" | curl -sS -m 40 -K - -X POST -H 'Content-Type: application/json' --data-binary @"$T/pic.json" "$API/functions/v1/newyear-notify" 2>&1 || true)
  U=$(printf '%s' "$R" | grep -o '"url":"[^"]*"' | cut -d'"' -f4 || true); [ -n "$U" ] && break; sleep "$W"
done
C=""; [ -n "$U" ] && C=$(curl -sS -m 20 -o /dev/null -w '%{http_code} %{content_type}' "$U" 2>/dev/null || true)
case "$C" in
  "200 image/jpeg"*) echo "✓ rasm yuklash ishlayapti (yuklandi va ochildi)"; echo "✓ TAYYOR. Sinash: Telegramda t.me/Dameo_game?startapp=yil havolasini oching";;
  *) echo "✗ rasm yuklanmadi — shu qatorlarni Claudega yuboring:"; echo "  javob: ${R:0:200}"; echo "  ochilishi: ${C:-ochilmadi}"
     q "select '  joy: ' || coalesce((select id || ' ' || public || ' ' || coalesce(file_size_limit::text,'-') from storage.buckets where id = 'avatars'), 'yo''q') || ', qoidalar: ' || (select count(*) from pg_policies where schemaname = 'storage')" || true
     docker logs --since 3m "$FN" 2>&1 | grep -iE "year|storage|error" | tail -5 | cut -c1-200 || true
     S=$(docker ps --format '{{.Names}}' | grep storage | head -1 || true); [ -n "$S" ] && docker logs --since 3m "$S" 2>&1 | grep -iE '"level":(40|50|60)|error' | tail -4 | cut -c1-260 || true;;
esac

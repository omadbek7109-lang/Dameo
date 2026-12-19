#!/bin/bash
# DAMEO: ❄️ Qishki yarmarka (0080) — Dec 19, 2026. Everything in one command:
#   curl -s https://raw.githubusercontent.com/omadbek7109-lang/dameo/main/scripts/vps/winter-fair.sh | bash
# 1) database backup  2) migration 0080 (all or nothing)  3) payments + telegram-bot: the new part is merged INTO the
#    server copies (3-way merge, the server's own edits stay; on a conflict nothing is changed)  4) functions restart
# 5) the site is updated (dameo-update)
set -euo pipefail
RAW=https://raw.githubusercontent.com/omadbek7109-lang/dameo/main
BASE=https://raw.githubusercontent.com/omadbek7109-lang/dameo/60af436
TS=$(date +%Y%m%d%H%M%S)
command -v git >/dev/null || { echo "✗ git o'rnatilmagan"; exit 1; }
DB=$(docker ps --format '{{.Names}}' | grep -E '(^|[-_])db([-_][0-9]+)?$' | head -1 || true)
FN=$(docker ps --format '{{.Names}}' | grep -E 'edge-functions|functions' | head -1 || true)
[ -n "$DB" ] && [ -n "$FN" ] || { echo "✗ baza/functions konteyneri topilmadi"; exit 1; }

# the functions are merged first, into /tmp: if something does not fit, nothing on the server has changed yet
declare -A FILE
for f in payments telegram-bot; do
  P=$(find /opt/dameo -path "*functions/$f/index.ts" 2>/dev/null | grep -v node_modules | head -1 || true)
  [ -n "$P" ] || { echo "✗ $f topilmadi"; exit 1; }
  FILE[$f]=$P
  if grep -q "fr:" "$P"; then cp "$P" /tmp/$f.merged.ts; continue; fi
  curl -fsS "$BASE/supabase/functions/$f/index.ts" -o /tmp/$f.base.ts
  curl -fsS "$RAW/supabase/functions/$f/index.ts" -o /tmp/$f.new.ts
  cp "$P" /tmp/$f.mine.ts
  if ! git merge-file -p /tmp/$f.mine.ts /tmp/$f.base.ts /tmp/$f.new.ts > /tmp/$f.merged.ts 2>/dev/null || ! grep -q "fr:" /tmp/$f.merged.ts; then
    echo "✗ $f: to'qnashuv — hech narsaga tegmadim. Claudega yozing."; exit 1
  fi
done
curl -fsS "$RAW/supabase/migrations/0080_winter_fair.sql" -o /tmp/0080.sql

if docker exec "$DB" pg_dump -U postgres -d postgres -Fc -n public > "/root/dameo-oldin-$TS.dump" 2>/dev/null; then
  echo "✓ zaxira: /root/dameo-oldin-$TS.dump"
else
  rm -f "/root/dameo-oldin-$TS.dump"; echo "✗ baza zaxirasi olinmadi — to'xtadim, hech narsa o'zgarmadi"; exit 1
fi
docker exec -i "$DB" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -1 -q < /tmp/0080.sql 2>&1 | grep -v NOTICE || true
N=$(docker exec "$DB" psql -U postgres -d postgres -tAc "select count(*) from public.fair_offers where to_regprocedure('public.fair_payment_complete(uuid,text,text,int,bigint,jsonb)') is not null" 2>/dev/null || echo 0)
[ "$N" = 18 ] || { echo "✗ SQL o'tmadi (buyumlar: $N) — Claudega yozing"; exit 1; }
echo "✓ baza tayyor: $N ta buyum"
for f in payments telegram-bot; do
  P=${FILE[$f]}
  cmp -s /tmp/$f.merged.ts "$P" && { echo "• $f allaqachon yangi"; continue; }
  cp "$P" "$P.bak-$TS"
  cat /tmp/$f.merged.ts > "$P"
  echo "✓ $f yangilandi"
done
docker restart "$FN" >/dev/null
echo "✓ to'lov qismi qayta ishga tushdi"
if command -v dameo-update >/dev/null; then dameo-update </dev/null; else echo "Endi: dameo-update"; fi
docker exec "$DB" psql -U postgres -d postgres -tAc "select '❄️ Yarmarka: ' || to_char(starts_at at time zone 'Asia/Tashkent','DD.MM HH24:MI') || ' dan ' || to_char(ends_at at time zone 'Asia/Tashkent','DD.MM HH24:MI') || ' gacha' from public.fair_settings"

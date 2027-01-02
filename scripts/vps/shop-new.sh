#!/bin/bash
# DAMEO 0102 - 0105 (Jan 2, 2027): the four new numbered boards (Stars or coins) and the avatar page. Everything in one command:
#   curl -fsS https://raw.githubusercontent.com/omadbek7109-lang/dameo/main/scripts/vps/shop-new.sh | bash
#   another Stars price for the boards:  curl -fsS … | STARS=50 bash
# 1) payments + telegram-bot: the new part is merged INTO the server's copies, in /tmp (on a conflict nothing is changed)
# 2) dameo-update (the pictures come first)  3) full database backup  4) migrations, all or nothing  5) the two functions, restart
# Safe to run twice.
set -euo pipefail
GH=https://raw.githubusercontent.com/omadbek7109-lang/dameo
RAW=$GH/main
OLD=$GH/f6cbfa6868477d95b5a7d006f089da92aa1e85bf      # the functions before the avatars
AVA=$GH/c0cea4ab24af870baa6209563e619917245dfc3c      # … with the avatars
STARS="${STARS:-}"
[ -z "$STARS" ] || [[ "$STARS" =~ ^[1-9][0-9]{0,3}$ ]] || { echo "✗ STARS faqat raqam bo'lsin, masalan STARS=50"; exit 1; }
TS=$(date +%Y%m%d%H%M%S)
command -v git >/dev/null || { echo "✗ git o'rnatilmagan"; exit 1; }
DB=$(docker ps --format '{{.Names}}' | grep -E '(^|[-_])db([-_][0-9]+)?$' | head -1 || true)
FN=$(docker ps --format '{{.Names}}' | grep -E 'edge-functions|functions' | head -1 || true)
[ -n "$DB" ] && [ -n "$FN" ] || { echo "✗ baza/functions konteyneri topilmadi"; exit 1; }
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT

declare -A FILE HAS=([payments]="frame|avatar" [telegram-bot]="r.kind === 'avatar'") MARK=([payments]="order.limited" [telegram-bot]="r.limited")
for f in payments telegram-bot; do
  P=$(find /opt/dameo -path "*functions/$f/index.ts" 2>/dev/null | grep -v node_modules | head -1 || true)
  [ -n "$P" ] || { echo "✗ $f topilmadi — hech narsa o'zgarmadi"; exit 1; }
  FILE[$f]=$P
  if grep -qF "${MARK[$f]}" "$P"; then cp "$P" "$T/$f.merged.ts"; continue; fi
  BASE=$OLD; if grep -qF "${HAS[$f]}" "$P"; then BASE=$AVA; fi
  curl -fsS "$BASE/supabase/functions/$f/index.ts" -o "$T/$f.base.ts"
  curl -fsS "$RAW/supabase/functions/$f/index.ts" -o "$T/$f.new.ts"
  cp "$P" "$T/$f.mine.ts"
  if ! git merge-file -p "$T/$f.mine.ts" "$T/$f.base.ts" "$T/$f.new.ts" > "$T/$f.merged.ts" 2>/dev/null || ! grep -qF "${MARK[$f]}" "$T/$f.merged.ts"; then
    echo "✗ $f: to'qnashuv — hech narsa o'zgarmadi. Rasmini Claudega yuboring"; exit 1
  fi
done
for M in 0102_new_boards 0103_avatars 0104_boards_stars 0105_sakura_own_slug; do curl -fsS "$RAW/supabase/migrations/$M.sql" >> "$T/all.sql"; echo >> "$T/all.sql"; done
if [ -n "$STARS" ]; then echo "update public.fair_offers set stars = $STARS where kind = 'board' and id in ('qoplon-board', 'ormon-board', 'ametist-board', 'sakura-gold-board');" >> "$T/all.sql"; fi

dameo-update </dev/null
for n in boards/qoplon boards/ormon boards/ametist boards/sakura ava/boss ava/fire; do
  [ -s "/var/www/dameo.uz/$n.webp" ] || { echo "✗ saytda $n rasmi yo'q — do'konga hech narsa qo'shilmadi, rasmini Claudega yuboring"; exit 1; }
done
mkdir -p /root/dameo-backups
BK=/root/dameo-backups/before-shop-$TS.dump
docker exec "$DB" pg_dump -U postgres -d postgres -Fc </dev/null > "$BK" || { echo "✗ zaxira olinmadi, do'konga hech narsa qo'shilmadi — rasmini Claudega yuboring"; exit 1; }
[ -s "$BK" ] || { echo "✗ zaxira bo'sh chiqdi, do'konga hech narsa qo'shilmadi"; exit 1; }
echo "✓ zaxira: $BK ($(du -h "$BK" | cut -f1))"
# the functions first (they only add new answers), then the goods: nobody can order before the payment part knows them
CH=0
for f in payments telegram-bot; do
  P=${FILE[$f]}
  cmp -s "$T/$f.merged.ts" "$P" && { echo "• $f allaqachon yangi"; continue; }
  cp "$P" "$P.bak-$TS"
  cat "$T/$f.merged.ts" > "$P"
  CH=1; echo "✓ $f yangilandi"
done
if [ $CH = 1 ]; then docker restart "$FN" >/dev/null; echo "✓ to'lov qismi qayta ishga tushdi"; fi
docker exec -i -e PGOPTIONS='-c client_min_messages=warning' "$DB" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -1 -q < "$T/all.sql" \
  || { echo "✗ baza qismi qo'shilmadi, bazada hech narsa o'zgarmadi — rasmini Claudega yuboring"; exit 1; }
echo "✓ do'konda:"
docker exec "$DB" psql -U postgres -d postgres -At -c "select '   ♟ ' || i.name_uz || ' — ⭐ ' || o.stars || ' / 🪙 ' || i.price || ', ' || (s.supply - s.sold) || '/' || s.supply || ' dona qoldi' from public.board_inventory s join public.shop_items i on i.slug = s.slug join public.fair_offers o on o.kind = 'board' and o.id = s.slug where i.active and not i.retired and s.slug in ('qoplon-board','ormon-board','ametist-board','sakura-gold-board') order by i.sort" -c "select '   🖼 ' || name_uz || ' — ⭐ ' || stars || ' / 🪙 ' || coins from public.fair_offers where kind = 'avatar' order by stars desc, name_uz" </dev/null

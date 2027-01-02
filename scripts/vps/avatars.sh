#!/bin/bash
# DAMEO 0103 (Jan 2, 2027): 🖼 ready-made profile pictures for Stars or coins. Everything in one command:
#   curl -fsS https://raw.githubusercontent.com/omadbek7109-lang/dameo/main/scripts/vps/avatars.sh | bash
# 1) payments + telegram-bot: the new part is merged INTO the server's copies, in /tmp (on a conflict nothing is changed)
# 2) full database backup  3) migration 0103, all or nothing  4) the two functions, restart  5) dameo-update. Safe to run twice.
set -euo pipefail
RAW=https://raw.githubusercontent.com/omadbek7109-lang/dameo/main
BASE=https://raw.githubusercontent.com/omadbek7109-lang/dameo/f6cbfa6868477d95b5a7d006f089da92aa1e85bf
TS=$(date +%Y%m%d%H%M%S)
command -v git >/dev/null || { echo "✗ git o'rnatilmagan"; exit 1; }
DB=$(docker ps --format '{{.Names}}' | grep -E '(^|[-_])db([-_][0-9]+)?$' | head -1 || true)
FN=$(docker ps --format '{{.Names}}' | grep -E 'edge-functions|functions' | head -1 || true)
[ -n "$DB" ] && [ -n "$FN" ] || { echo "✗ baza/functions konteyneri topilmadi"; exit 1; }
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT

declare -A FILE MARK=([payments]="frame|avatar" [telegram-bot]="r.kind === 'avatar'")
for f in payments telegram-bot; do
  P=$(find /opt/dameo -path "*functions/$f/index.ts" 2>/dev/null | grep -v node_modules | head -1 || true)
  [ -n "$P" ] || { echo "✗ $f topilmadi — hech narsa o'zgarmadi"; exit 1; }
  FILE[$f]=$P
  if grep -qF "${MARK[$f]}" "$P"; then cp "$P" "$T/$f.merged.ts"; continue; fi
  curl -fsS "$BASE/supabase/functions/$f/index.ts" -o "$T/$f.base.ts"
  curl -fsS "$RAW/supabase/functions/$f/index.ts" -o "$T/$f.new.ts"
  cp "$P" "$T/$f.mine.ts"
  if ! git merge-file -p "$T/$f.mine.ts" "$T/$f.base.ts" "$T/$f.new.ts" > "$T/$f.merged.ts" 2>/dev/null || ! grep -qF "${MARK[$f]}" "$T/$f.merged.ts"; then
    echo "✗ $f: to'qnashuv — hech narsa o'zgarmadi. Rasmini Claudega yuboring"; exit 1
  fi
done
curl -fsS "$RAW/supabase/migrations/0103_avatars.sql" -o "$T/0103.sql"

mkdir -p /root/dameo-backups
BK=/root/dameo-backups/before-avatars-$TS.dump
docker exec "$DB" pg_dump -U postgres -d postgres -Fc </dev/null > "$BK" || { echo "✗ zaxira olinmadi, hech narsa o'zgarmadi — rasmini Claudega yuboring"; exit 1; }
[ -s "$BK" ] || { echo "✗ zaxira bo'sh chiqdi, hech narsa o'zgarmadi"; exit 1; }
echo "✓ zaxira: $BK ($(du -h "$BK" | cut -f1))"
docker exec -i -e PGOPTIONS='-c client_min_messages=warning' "$DB" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -1 -q < "$T/0103.sql" \
  || { echo "✗ qo'shilmadi, hech narsa o'zgarmadi — rasmini Claudega yuboring"; exit 1; }
echo "✓ baza tayyor: $(docker exec "$DB" psql -U postgres -d postgres -tAc "select count(*) from public.fair_offers where kind = 'avatar'" </dev/null) ta taklif"
CH=0
for f in payments telegram-bot; do
  P=${FILE[$f]}
  cmp -s "$T/$f.merged.ts" "$P" && { echo "• $f allaqachon yangi"; continue; }
  cp "$P" "$P.bak-$TS"
  cat "$T/$f.merged.ts" > "$P"
  CH=1; echo "✓ $f yangilandi"
done
if [ $CH = 1 ]; then docker restart "$FN" >/dev/null; echo "✓ to'lov qismi qayta ishga tushdi"; fi
dameo-update </dev/null
